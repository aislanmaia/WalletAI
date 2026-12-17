import { http, HttpResponse } from "msw";
import fixtures from "../api/__fixtures__/overview.example.json";
import { overviewApi, overviewEmpty, mergeDeep, money } from "./fakeOverviewApi.js";

/**
 * Apoio dos testes de tela da Visão Geral (lote B): o relógio de abril de 2026 que os testes antigos usavam e uma API
 * dublada que responde CADA período pedido pela tela (`date_start`/`date_end`), partindo de uma organização sem nada e
 * mudando só o que o teste conta. Tudo vem do contrato (`overviewEmpty` + `overviewForPeriod` de `fakeOverviewApi.js`).
 */

/** O relógio dos testes de abril: 15/04/2026 (dia 15 de 30). */
export const APRIL_TODAY = new Date(2026, 3, 15, 10, 0, 0);
export const APRIL_TODAY_YMD = "2026-04-15";

/**
 * @param {object} [options]
 *  `today` (YYYY-MM-DD, o dia da organização), `declaredIncome` (renda de referência; `null` = sem), `totalIncome`, `spent`
 *  (gasto bruto), `refunds`, `over` (o que muda da resposta: objeto, ou `(params) => objeto` com os parâmetros do pedido);
 *  o resto vai para `overviewApi` (`baseCurrency`, `delayMs`, `fail`, `sectionErrors`, `gate`...).
 */
export function periodApi({ today = APRIL_TODAY_YMD, declaredIncome = null, totalIncome = 1000, spent = 400, refunds = 0, over = {}, ...apiOptions } = {}) {
  return overviewApi({
    ...apiOptions,
    respond: (q) => {
      const base = overviewEmpty({ today, start: q.date_start, end: q.date_end, declaredIncome, totalIncome, spent });
      const net = spent - refunds;
      const withRefunds = refunds
        ? mergeDeep(base, { totals: { refunds: money(refunds), expenses: money(net), result: money(totalIncome - net) } })
        : base;
      // `overviewEmpty` troca o bloco `assessment` inteiro: o mês da frase volta a ser o do período pedido.
      // Os avisos e os próximos 14 dias são sempre os de HOJE, seja qual for o período pedido (o servidor os data pelo dia da organização).
      const lastOfMonth = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate();
      const withMonth = mergeDeep(withRefunds, {
        assessment: { statement_month: String(q.date_start).slice(0, 7) },
        alerts: { as_of_date: today, period_start: `${today.slice(0, 7)}-01`, period_end: `${today.slice(0, 7)}-${String(lastOfMonth).padStart(2, "0")}`, days_remaining: lastOfMonth - Number(today.slice(8, 10)) },
        budgets: { month: today.slice(0, 7) },
      });
      return mergeDeep(withMonth, typeof over === "function" ? over(q) : over);
    },
  });
}

/** Um corpo de `assessment.situation` (`code`, `level` e `figures`). */
export const situation = (code, figures = {}, level = "good") => ({ code, level, figures });

/**
 * Uma transação recente do contrato (`recent_transactions.items`): só o que a linha desenha; o resto vem do exemplo.
 * Com `color`, a categoria vem como etiqueta de verdade (`tags.categoria`) com essa cor; sem ela, só o nome em `category`.
 */
export function txItem({ id, description, value, type = "expense", date = "2026-04-10", currency = "BRL", category = "Alimentação", color = null, ...rest }) {
  const fixtureTag = fixtures.overview_current_month.recent_transactions.items[0].tags.categoria[0];
  const tags = color ? { categoria: [{ ...fixtureTag, id: `tag-${category}`, name: category, label: category, color, system_key: null, is_default: false }] } : { categoria: [] };
  return {
    ...mergeDeep(fixtures.overview_current_month.recent_transactions.items[0], { id, description, type, value: money(value, currency), date, status: "confirmed", installment_info: null, category, ...rest }),
    tags,
  };
}

/** Um bloco `balance` a partir do total e das contas (`[{ id, name, institution, balance }]`); com `reserved`, vem a divisão disponível × reservado. */
export function balanceOf({ total, currency = "BRL", accounts = null, reserved = 0, goals = null, afterUnpaid = null, opening = null, atDate = "2026-04-15" } = {}) {
  const list = accounts ?? [{ id: "a1", name: "Conta corrente", institution: "Banco", balance: total ?? 5000 }];
  const cur = (a) => a.currency ?? currency;
  const sums = new Map();
  for (const a of list) sums.set(cur(a), (sums.get(cur(a)) ?? 0) + a.balance);
  const sum = [...sums.values()].reduce((x, y) => x + y, 0);
  const single = sums.size === 1;
  const totalValue = total ?? sum;
  const goalList = goals ?? (reserved > 0 ? [{ id: "g1", name: "Viagem", amount: reserved }] : []);
  return {
    basis: "today",
    at_date: atDate,
    known: true,
    negative: [...sums.values()].some((v) => v < 0),
    by_currency: [...sums.entries()].map(([c, v]) => money(v, c)),
    converted_total: single ? money(totalValue, currency) : null,
    consolidation: null,
    account_count: list.length,
    accounts: list.map((a) => ({ account_id: a.id, name: a.name, institution: a.institution ?? null, balance: money(a.balance, cur(a)) })),
    after_unpaid_invoices: afterUnpaid ? { amount: money(afterUnpaid.amount, currency), invoices_total: money(afterUnpaid.invoicesTotal, currency) } : null,
    opening_date: opening === null ? null : "2026-03-31",
    opening: opening === null ? null : money(opening, currency),
    reserve_as_of: atDate,
    total_available: single ? money(totalValue, currency) : null,
    reserved: single ? money(reserved, currency) : null,
    available: single ? money(totalValue - reserved, currency) : null,
    reserve_state: single ? "within_available" : null,
    using_goal_money: null,
    overdraft: null,
    reserve_consolidation: null,
    reserved_goals: goalList.map((g) => ({ goal_id: g.id, name: g.name, amount: money(g.amount, currency) })),
  };
}

/** O saldo de um dia que JÁ PASSOU (último dia de um período encerrado): sem a divisão pelas metas nem a projeção das faturas. */
export function closingBalanceOf({ accounts, atDate, opening = null, currency = "BRL" }) {
  const b = balanceOf({ accounts, atDate, opening, currency });
  return { ...b, basis: "end_of_period", after_unpaid_invoices: null, total_available: null, reserved: null, available: null, reserve_state: null, reserved_goals: null };
}

/** O saldo que o servidor não soube calcular (`known: false`): nada de número, nada de zero. */
export const unknownBalance = (atDate) => ({ ...balanceOf({ accounts: [], total: 0, atDate }), known: false, negative: false, by_currency: [], converted_total: null, account_count: 0, total_available: null, reserved: null, available: null, reserve_state: null });

/** Um aviso de fatura (`invoice_due`) e um de orçamento perto do limite, no formato do contrato. */
export const invoiceAlert = (over = {}) => mergeDeep(fixtures.overview_current_month.alerts.items[0], over);
export const budgetAlert = (over = {}) => mergeDeep(fixtures.overview_current_month.alerts.items[1], over);

/** Um item de `upcoming_recurring` (as próximas recorrências). */
export const upcomingItem = ({ id, description, value, date, currency = "BRL" }) => ({ series_id: id, date, description, amount: money(value, currency) });

/** Segura a leitura da organização (a moeda base) até o teste resolver `promise`. Use com `server.use(...)`. */
export function orgGate(promise, baseCurrency = "BRL") {
  return http.get("*/v1/organizations/:id", async ({ params }) => {
    await promise;
    return HttpResponse.json({ id: params.id, name: "Org", base_currency: baseCurrency });
  });
}

/** Promessa que o teste resolve quando quiser. */
export function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}
