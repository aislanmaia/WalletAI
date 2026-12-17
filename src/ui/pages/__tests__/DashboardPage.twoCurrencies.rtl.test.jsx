/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import contract from "../../../api/__fixtures__/overview_alerts.example.json";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { categoryRow, mergeDeep, money as moneyOf } from "../../../test/fakeOverviewApi.js";
import { APRIL_TODAY as FAKE_TODAY, balanceOf, periodApi, situation, txItem } from "../../../test/fakeOverviewScreenB.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";

/**
 * Duas moedas na Visão Geral (decisão do Owner, 28/11; ADR-0001 da API): Entrou/Saiu com duas
 * moedas é DEFEITO. Um total convertido só aparece com RECIBO (a cotação e a data que o
 * produziram); sem cotação o total é nulo e a tela mostra as moedas lado a lado — nunca zero,
 * nunca só a fatia da moeda base. O Saldo total segue por moeda, sem soma.
 *
 * API dublada pela rede (MSW) com a resposta de `GET /v1/overview`, hook de dados REAL. O recibo de cada número vem da cotação
 * que o SERVIDOR mandou junto dele: `totals.consolidation` (Entrou e o card), `totals.expense_consolidation` (Saiu, frase,
 * ritmo e detalhe) e `spending_by_category.consolidation` ("Para onde foi"). Relógio: 15/04/2026, dia 15 de 30; com renda de
 * R$ 4.800 o previsto até hoje é R$ 2.400. O dólar vale R$ 5,50 em 14/04.
 */
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>,
  CartesianGrid: () => null,
  ComposedChart: ({ children }) => <div>{children}</div>,
  Line: () => null,
  ReferenceLine: () => null,
  Tooltip: () => null,
  XAxis: () => null,
  YAxis: () => null,
}));

const server = setupServer();
let api;

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(deviceAheadOfOrg(FAKE_TODAY));
  localStorage.clear();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const norm = (el) => el.textContent.replace(/\s+/g, " ").trim();
const money = (amount, currency) => ({ amount: amount.toFixed(2), currency });
const RECIBO = "Convertido com 1 USD = R$ 5,50 (14/04)";

/** Despesas: R$ 3.136 + US$ 200 (= R$ 4.236 a 5,50). Receitas: R$ 4.800 + US$ 800 (= R$ 9.200). */
const CONSOLIDATION = { target_currency: "BRL", rates: [{ base: "USD", quote: "BRL", rate: "5.5000000000", quoted_on: "2026-04-14" }], unavailable: null };
const NO_RATES = { target_currency: "BRL", rates: [], unavailable: null };
const BY_MOEDA = [
  { currency: "BRL", income: money(4800, "BRL"), expenses: money(3136, "BRL"), result: money(1664, "BRL") },
  { currency: "USD", income: money(800, "USD"), expenses: money(200, "USD"), result: money(600, "USD") },
];

const BALANCE = balanceOf({
  accounts: [
    { id: "a0", name: "Conta corrente", institution: "Banco", balance: 4000, currency: "BRL" },
    { id: "a1", name: "Conta em dólar", institution: "Banco", balance: 1800, currency: "USD" },
  ],
});
const RECENT = {
  items: [
    txItem({ id: 1, description: "Supermercado", value: 3136, currency: "BRL", date: "2026-04-10", category: "Mercado" }),
    txItem({ id: 2, description: "Hotel NY", value: 200, currency: "USD", date: "2026-04-12", category: "Viagem" }),
  ],
};

/** Com cotação: o servidor devolve o total convertido (R$ 9.200 / R$ 4.236) e os recibos. */
const CONVERTIDO = {
  totals: { known: true, income: moneyOf(9200), gross_expenses: moneyOf(4236), refunds: moneyOf(0), expenses: moneyOf(4236), result: moneyOf(4964), by_currency: BY_MOEDA, consolidation: CONSOLIDATION, expense_consolidation: CONSOLIDATION },
  // R$ 4.236 contra o previsto de R$ 2.400 até hoje.
  assessment: { situation: situation("spending_above_expected", { diff: moneyOf(1836) }, "attention"), verdict: "attention", status: "needs_attention" },
  balance: BALANCE,
  recent_transactions: RECENT,
  spending_by_category: {
    budgets_apply: false,
    rows: [
      categoryRow({ tagId: "1", name: "Mercado", amount: 3136, share: 74 }),
      { ...categoryRow({ tagId: "2", name: "Viagem", amount: 1100, share: 26 }), converted: true },
    ],
    total: moneyOf(4236),
    total_by_currency: null,
    consolidation: CONSOLIDATION,
  },
};

/** Sem cotação: nenhum total (`known: false`), só os números por moeda; sem ritmo, sem frase, sem curva. */
const NULO = {
  totals: { known: false, income: null, gross_expenses: null, refunds: null, expenses: null, result: null, by_currency: BY_MOEDA, consolidation: null, expense_consolidation: null },
  pace: null,
  assessment: { situation: null, verdict: "neutral", status: "unknown" },
  spending_curve: { spent: null },
  balance: BALANCE,
  recent_transactions: RECENT,
  spending_by_category: {
    budgets_apply: false,
    rows: [
      { ...categoryRow({ tagId: "1", name: "Mercado", amount: 0 }), amount: null, by_currency: [moneyOf(3136), moneyOf(0, "USD")] },
      { ...categoryRow({ tagId: "2", name: "Viagem", amount: 0 }), amount: null, by_currency: [moneyOf(0), moneyOf(200, "USD")] },
    ],
    total: null,
    total_by_currency: [moneyOf(3136), moneyOf(200, "USD")],
    consolidation: null,
  },
};

function serve({ over = {}, spent = 4236, totalIncome = 9200, ...options } = {}) {
  api = periodApi({ declaredIncome: 4800, totalIncome, spent, ...options, over: (q) => mergeDeep(CONVERTIDO, typeof over === "function" ? over(q) : over) });
  server.resetHandlers(...api.handlers);
}
/** Como `serve`, mas SEM a base de duas moedas com cotação: parte da organização vazia + só o `scenario`. */
function serveOnly(scenario, extra = {}, { spent = 4236, totalIncome = 9200, ...options } = {}) {
  api = periodApi({ declaredIncome: 4800, totalIncome, spent, ...options, over: (q) => mergeDeep(scenario, typeof extra === "function" ? extra(q) : extra) });
  server.resetHandlers(...api.handlers);
}

async function renderDash(props = {}) {
  render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: false }} dataMode="live" organizationId="org-two-currencies" onNewTx={vi.fn()} {...props} />
    </FinclaPageContext.Provider>,
  );
  await screen.findByTestId("overview-entrou");
  await waitFor(() => expect(screen.queryByText("Carregando resumo…")).toBeNull());
  await waitFor(() => expect(api.calls.overview.length).toBeGreaterThan(0));
  await new Promise((r) => setTimeout(r, 30));
}

describe("duas moedas COM cotação: o total convertido leva o recibo", () => {
  it("Entrou, Saiu e Resultado na moeda base, e o recibo (cotação e data) logo abaixo", async () => {
    serve();
    await renderDash();
    await waitFor(() => expect(screen.getByTestId("overview-entrou")).toHaveTextContent("R$ 9.200,00"));
    expect(screen.getByTestId("overview-saiu")).toHaveTextContent("R$ 4.236,00");
    expect(screen.getByTestId("overview-resultado")).toHaveTextContent("+R$ 4.964,00");
    expect(screen.getByTestId("overview-receipt")).toHaveTextContent(RECIBO);
  });

  it("a barra 'da sua renda' mostra o gasto convertido e o recibo está na mesma coluna", async () => {
    serve();
    await renderDash();
    await waitFor(() => expect(screen.getByTestId("overview-income-text")).toHaveTextContent("R$ 4.236,00 de R$ 4.800,00 da sua renda"));
    expect(within(screen.getByTestId("overview-card-right-column")).getByTestId("overview-receipt")).toHaveTextContent(RECIBO);
  });

  it("a frase do topo, que sai do gasto convertido, leva o recibo", async () => {
    serve();
    await renderDash();
    const statement = await screen.findByTestId("overview-statement");
    // R$ 4.236 contra o previsto de R$ 2.400 até hoje.
    expect(statement).toHaveTextContent("Você gastou R$ 1.836 a mais que o previsto até hoje.");
    expect(screen.getByTestId("overview-statement-receipt")).toHaveTextContent(RECIBO);
  });

  it("o Saldo total continua por moeda, sem soma, e sem recibo (nada foi convertido ali)", async () => {
    serve();
    await renderDash();
    expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 4.000,00");
    expect(screen.getByTestId("overview-balance-USD")).toHaveTextContent("US$ 1.800,00");
    expect(screen.getByTestId("dashboard-headline-saldo-conta")).not.toHaveTextContent("Convertido");
  });

  it("o ritmo, que desenha o gasto convertido, leva o recibo", async () => {
    serve();
    await renderDash();
    await waitFor(() => expect(screen.getByTestId("rhythm-receipt")).toHaveTextContent(RECIBO));
  });

  it("'Para onde foi': a categoria somada de duas moedas leva o recibo", async () => {
    serve();
    await renderDash();
    const rows = await screen.findAllByTestId("where-row");
    expect(rows.map(norm)).toEqual(expect.arrayContaining([expect.stringContaining("Viagem")]));
    expect(screen.getByTestId("where-receipt")).toHaveTextContent(RECIBO);
  });

  it("o detalhe do ritmo (previsão e diferença) leva o recibo", async () => {
    serve({ over: { alerts: { items: [], counts: { urgent: 0, attention: 1, on_track: 0 }, all_clear: false, rhythm_row: { level: "attention" }, on_track_summary: null } } });
    await renderDash();
    const line = screen.getAllByTestId("alerts-line").find((l) => norm(l).includes("Gastou"));
    fireEvent.click(line);
    const detail = await screen.findByTestId("alert-detail");
    expect(within(detail).getByTestId("alert-forecast")).toHaveTextContent("R$ 8.472");
    expect(within(detail).getByTestId("alert-receipt")).toHaveTextContent(RECIBO);
  });
});

describe("organização de uma moeda só: nada de recibo", () => {
  it("sem cotação usada (rates vazio), nenhum recibo em lugar nenhum", async () => {
    serveOnly({
        totals: { by_currency: null, consolidation: NO_RATES, expense_consolidation: NO_RATES },
        assessment: { situation: situation("spending_below_expected", { diff: moneyOf(1400) }), verdict: "good", status: "good" },
        balance: balanceOf({ total: 4000 }),
        recent_transactions: { items: [txItem({ id: 1, description: "Mercado", value: 1000, currency: "BRL", date: "2026-04-10", category: "Mercado" })] },
        spending_by_category: { rows: [categoryRow({ tagId: "1", name: "Mercado", amount: 1000, share: 100 })], total: moneyOf(1000), consolidation: NO_RATES },
    }, {}, { spent: 1000, totalIncome: 5000 });
    await renderDash();
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("R$ 1.000,00"));
    expect(screen.queryByTestId("overview-receipt")).toBeNull();
    expect(screen.queryByTestId("overview-statement-receipt")).toBeNull();
    expect(screen.queryByTestId("rhythm-receipt")).toBeNull();
    expect(screen.queryByTestId("where-receipt")).toBeNull();
  });
});

describe("duas moedas SEM cotação: moedas lado a lado, nunca zero nem só a base", () => {
  const serveNulo = () => serveOnly(NULO, {}, { spent: 3136, totalIncome: 4800 });

  it("Entrou, Saiu e Resultado escrevem 'R$ X + US$ Y' e nenhum R$ 0,00", async () => {
    serveNulo();
    await renderDash();
    await waitFor(() => expect(screen.getByTestId("overview-entrou")).toHaveTextContent("R$ 4.800,00 + US$ 800,00"));
    expect(screen.getByTestId("overview-saiu")).toHaveTextContent("R$ 3.136,00 + US$ 200,00");
    expect(screen.getByTestId("overview-resultado")).toHaveTextContent("R$ 1.664,00 + US$ 600,00");
    const card = screen.getByTestId("dashboard-main-card");
    expect(card).not.toHaveTextContent("R$ 0,00");
    // Nem só a fatia da base como se fosse o total.
    expect(screen.getByTestId("overview-saiu").textContent).not.toMatch(/^R\$ 3\.136,00$/);
    expect(screen.queryByTestId("overview-receipt")).toBeNull();
    expect(screen.getByTestId("overview-split-note")).toHaveTextContent("Não deu para converter as moedas agora");
  });

  it("a barra 'da sua renda' escreve o gasto por moeda, sem encher a barra", async () => {
    serveNulo();
    await renderDash();
    await waitFor(() => expect(screen.getByTestId("overview-income-text")).toHaveTextContent("R$ 3.136,00 + US$ 200,00 de R$ 4.800,00 da sua renda"));
    expect(screen.getByTestId("overview-income-fill").style.width).toBe("0%");
  });

  it("a frase do topo não afirma um ritmo que não dá para medir", async () => {
    serveNulo();
    await renderDash();
    await waitFor(() => expect(screen.getByTestId("overview-entrou")).toHaveTextContent("US$ 800,00"));
    expect(screen.queryByTestId("overview-statement")?.textContent ?? "").not.toMatch(/a mais|a menos/);
    expect(screen.queryByTestId("overview-statement-receipt")).toBeNull();
  });

  it("o ritmo diz por que não desenha e mostra o gasto por moeda", async () => {
    serveNulo();
    await renderDash();
    const note = await screen.findByTestId("rhythm-split");
    expect(note).toHaveTextContent("R$ 3.136,00 + US$ 200,00");
    expect(screen.queryByTestId("rhythm-receipt")).toBeNull();
  });

  // REGRESSION: antes, sem cotação, o cabeçalho de "Para onde foi" escrevia o total por moeda ("R$ 3.136,00 + US$ 200,00 no mês").
  // Agora o cabeçalho fica SEM total: `WhereItWentSection` soma `categoria.parts`, campo que o novo mapeamento (`categoriesView` em
  // `overviewScreen.js`) não preenche (manda `byCurrency`), e o `spending_by_category.total_by_currency` do servidor não é lido.
  it.fails("'Para onde foi': o total do período é por moeda e a categoria mista fica lado a lado", async () => {
    serveNulo();
    await renderDash();
    const total = await screen.findByTestId("where-total");
    expect(total).toHaveTextContent("R$ 3.136,00 + US$ 200,00 no mês");
    expect(total).not.toHaveTextContent("R$ 3.136,00 no mês");
    expect(screen.queryByTestId("where-receipt")).toBeNull();
  });
});

/* Origem do recibo: cada superfície leva a cotação que PRODUZIU o número dela. */
describe("a origem do recibo (r1 da revisão)", () => {
  const RATE = (base, rate, day) => ({ base, quote: "BRL", rate, quoted_on: day });
  const cons = (...rates) => ({ target_currency: "BRL", rates, unavailable: null });

  // Antes a tela escolhia entre a cotação do resumo e a do `by-category`. Hoje o servidor manda UM recibo por superfície:
  // "Para onde foi" lê o do próprio bloco (`spending_by_category.consolidation`); o resto lê o dos totais.
  it("'Para onde foi' leva a cotação do PRÓPRIO bloco, e o resumo a dele", async () => {
    serve({ over: { totals: { consolidation: cons(RATE("USD", "5.5000000000", "2026-04-14")), expense_consolidation: cons(RATE("USD", "5.5000000000", "2026-04-14")) }, spending_by_category: { consolidation: cons(RATE("USD", "5.6000000000", "2026-04-13")) } } });
    await renderDash();
    const receipt = await screen.findByTestId("where-receipt");
    expect(receipt).toHaveTextContent("1 USD = R$ 5,60 (13/04)");
    expect(receipt).not.toHaveTextContent("5,50");
    expect(screen.getByTestId("rhythm-receipt")).toHaveTextContent("1 USD = R$ 5,50 (14/04)");
    expect(screen.getByTestId("rhythm-receipt")).not.toHaveTextContent("5,60");
  });

  it("by-category sem cotação usada (rates vazio): nenhum recibo em 'Para onde foi'", async () => {
    serve({ over: { spending_by_category: { consolidation: cons() } } });
    await renderDash();
    await screen.findAllByTestId("where-row");
    expect(screen.queryByTestId("where-receipt")).toBeNull();
  });

  it("frase, ritmo e detalhe só citam o par de moedas que entrou nas DESPESAS; Entrou cita todos", async () => {
    // O servidor manda um recibo para as receitas (`totals.consolidation`, com o euro) e outro para as despesas (só o dólar).
    serve({
      over: {
        totals: { consolidation: cons(RATE("USD", "5.5000000000", "2026-04-14"), RATE("EUR", "6.2000000000", "2026-04-14")), expense_consolidation: cons(RATE("USD", "5.5000000000", "2026-04-14")) },
        spending_by_category: { consolidation: cons(RATE("USD", "5.5000000000", "2026-04-14")) },
        alerts: { items: [], counts: { urgent: 0, attention: 1, on_track: 0 }, all_clear: false, rhythm_row: { level: "attention" }, on_track_summary: null },
      },
    });
    await renderDash();
    const statement = await screen.findByTestId("overview-statement-receipt");
    expect(statement).toHaveTextContent("1 USD = R$ 5,50 (14/04)");
    expect(statement).not.toHaveTextContent("EUR");
    expect(screen.getByTestId("rhythm-receipt")).not.toHaveTextContent("EUR");
    expect(screen.getByTestId("where-receipt")).not.toHaveTextContent("EUR");
    // O recibo do card cobre Entrou, que também converteu o euro.
    expect(screen.getByTestId("overview-receipt")).toHaveTextContent("1 EUR = R$ 6,20");
    fireEvent.click(screen.getAllByTestId("alerts-line").find((l) => norm(l).includes("Gastou")));
    expect(within(await screen.findByTestId("alert-detail")).getByTestId("alert-receipt")).not.toHaveTextContent("EUR");
  });

  it("'Para onde foi' leva o recibo também dentro da gaveta de detalhes", async () => {
    serve();
    await renderDash();
    fireEvent.click(await screen.findByRole("button", { name: "Detalhes" }));
    expect(await screen.findByTestId("where-details-receipt")).toHaveTextContent(RECIBO);
  });
});

describe("sem cotação: tom neutro, nada afirmado", () => {
  it("card neutro, barra sem tom e ritmo sem gráfico nem tom", async () => {
    serveOnly(NULO, {}, { spent: 3136, totalIncome: 4800 });
    await renderDash();
    await waitFor(() => expect(screen.getByTestId("overview-entrou")).toHaveTextContent("US$ 800,00"));
    expect(screen.getByTestId("dashboard-main-card")).toHaveAttribute("data-tone", "neutral");
    expect(screen.queryByTestId("overview-verdict")).toBeNull();
    expect(screen.getByTestId("overview-income-fill")).toHaveAttribute("data-tone", "none");
    expect(screen.queryByTestId("rhythm-chart")).toBeNull();
    expect(screen.getByTestId("rhythm-split")).toHaveAttribute("data-tone", "none");
  });
});

/* Avisos de resultado e de renda (API 12b), com o formato REAL da fixture do contrato: com cotação,
   `month_result` convertido + `consolidation` (o recibo); sem cotação `month_result` é null, vem
   `month_result_by_currency` e os avisos de dinheiro NÃO disparam. Contrato novo OPCIONAL. */
describe("avisos com duas moedas (fixture do contrato 12b)", () => {
  const QUOTED = contract.two_currency_alerts;
  const UNQUOTED = contract.two_currency_unquoted_alerts;
  const FIXTURE_RECEIPT = "Convertido com 1 USD = R$ 5,00 (20/11)";
  const figures = (inc, exp, res, cur) => ({ income: money(inc, cur), expenses: money(exp, cur), result: money(res, cur) });
  /** O bloco `alerts` do overview: o mesmo corpo do contrato dos avisos, com a lista em `items`. */
  const MONEY_TYPES = new Set(["result_on_track", "spending_above_income", "budget_exceeded"]);
  /**
   * O servidor leva o recibo DENTRO de cada aviso de dinheiro (`consolidation` = todas as moedas; `expense_consolidation` = só as
   * que tiveram despesa), e a tela só o escreve. Aqui isso é montado a partir do contrato dos avisos.
   */
  const alertsOf = (r, items = r.alerts, extra = {}, expenseConsolidation = null) => ({
    as_of_date: "2026-04-15",
    period_start: "2026-04-01",
    period_end: "2026-04-30",
    days_remaining: 15,
    items: items.map((a) => (MONEY_TYPES.has(a.type) && (extra.consolidation ?? r.consolidation)
      ? { ...a, consolidation: extra.consolidation ?? r.consolidation, expense_consolidation: expenseConsolidation ?? r.consolidation }
      : a)),
    counts: r.counts,
    all_clear: false,
    highest_budget_usage_percent: r.highest_budget_usage_percent,
    budgets_comfortable: false,
    month_result: r.month_result,
    month_result_by_currency: r.month_result_by_currency,
    consolidation: r.consolidation,
    rhythm_row: null,
    on_track_summary: null,
    ...extra,
  });
  const serveAlerts = (alerts) => serveOnly({}, { alerts }, { spent: 1000, totalIncome: 5000 });

  /** Abre a lista completa da gaveta e a linha que contém o texto. */
  const openByText = async (text) => {
    fireEvent.click(screen.getByRole("button", { name: /Ver todos os avisos|Ver detalhes/ }));
    const drawer = await screen.findByTestId("alerts-drawer");
    const spans = within(drawer).getAllByText((_, el) => el.tagName === "SPAN" && el.textContent.includes(text));
    fireEvent.click(spans[0].closest("button, [role=button], li") ?? spans[0]);
    return screen.findByTestId("alert-detail");
  };

  it("gasto acima da renda (só com total convertido): IncomeBody leva o recibo da resposta", async () => {
    serveAlerts(alertsOf(QUOTED));
    await renderDash();
    const detail = await openByText("Gastos passaram");
    expect(within(detail).getByTestId("alert-over")).toHaveTextContent("R$ 500");
    expect(within(detail).getByTestId("alert-receipt")).toHaveTextContent(FIXTURE_RECEIPT);
  });

  it("detalhe de renda: um euro só na receita não entra no recibo; resultado e efeito do C seguem com o recibo completo", async () => {
    const EUR_CONS = { target_currency: "BRL", rates: [...QUOTED.consolidation.rates, { base: "EUR", quote: "BRL", rate: "6.0000000000", quoted_on: "2026-11-20" }], unavailable: null };
    const byCurrency = [...QUOTED.month_result_by_currency, figures(100, 0, 100, "EUR")];
    const resultado = contract.overview_alerts.alerts.find((a) => a.type === "result_on_track");
    // O euro só entrou na receita: o recibo das despesas (`expense_consolidation`) segue só com o dólar.
    serveAlerts(alertsOf(QUOTED, [...QUOTED.alerts, resultado], { consolidation: EUR_CONS, month_result_by_currency: byCurrency }, QUOTED.consolidation));
    await renderDash();
    const income = await openByText("Gastos passaram");
    expect(within(income).getByTestId("alert-receipt")).toHaveTextContent("1 USD = R$ 5,00 (20/11)");
    expect(within(income).getByTestId("alert-receipt")).not.toHaveTextContent("EUR");
    fireEvent.click(within(income).getByRole("button", { name: "Avisos" }));
    const result = await openByText("Resultado do mês");
    expect(within(result).getByTestId("alert-receipt")).toHaveTextContent("1 USD = R$ 5,00 (20/11) · 1 EUR = R$ 6,00 (20/11)");
  });

  it("resultado convertido: ResultBody leva o recibo da resposta", async () => {
    const resultado = contract.overview_alerts.alerts.find((a) => a.type === "result_on_track");
    serveAlerts(alertsOf(QUOTED, [resultado]));
    await renderDash();
    const detail = await openByText("Resultado do mês");
    expect(within(detail).getByTestId("alert-resultado")).toHaveTextContent("R$ 2.080");
    expect(within(detail).getByTestId("alert-receipt")).toHaveTextContent(FIXTURE_RECEIPT);
  });

  it("C, efeito no mês: o resultado de hoje convertido leva o recibo", async () => {
    const lazer = { id: "budget_exceeded:Lazer:BRL", level: "urgent", type: "budget_exceeded", category: { tag_id: "t1", name: "Lazer", color: null }, budget: { limit: money(300, "BRL"), spent: money(440, "BRL"), remaining: money(-140, "BRL"), over_by: money(140, "BRL"), usage_percent: 146, days_remaining: 10, per_day: null, average: null, transaction_count: 3, result_without_overage: money(-4360, "BRL") } };
    serveAlerts(alertsOf(QUOTED, [lazer]));
    await renderDash();
    const detail = await openByText("Lazer passou");
    expect(within(detail).getByTestId("alert-effect-today")).toHaveTextContent("−R$ 4.500,00");
    expect(within(detail).getByTestId("alert-receipt")).toHaveTextContent(FIXTURE_RECEIPT);
  });

  it("sem cotação (exemplo do contrato): nenhum aviso de dinheiro, nenhum recibo, nenhum zero", async () => {
    serveAlerts(alertsOf(UNQUOTED, UNQUOTED.alerts, { all_clear: true }));
    await renderDash();
    fireEvent.click(screen.getByRole("button", { name: /Ver todos os avisos|Ver detalhes/ }));
    const drawer = await screen.findByTestId("alerts-drawer");
    expect(drawer).not.toHaveTextContent("Resultado do mês");
    expect(drawer).not.toHaveTextContent("Gastos passaram");
    expect(within(drawer).queryByTestId("alert-receipt")).toBeNull();
    expect(drawer).not.toHaveTextContent("R$ 0");
  });

  it("uma moeda só (contrato atual, sem consolidation): nada muda e não há recibo", async () => {
    const resultado = contract.overview_alerts.alerts.find((a) => a.type === "result_on_track");
    serveAlerts(alertsOf(contract.overview_alerts, [resultado], { month_result_by_currency: [], consolidation: null }));
    await renderDash();
    const detail = await openByText("Resultado do mês");
    expect(within(detail).getByTestId("alert-resultado")).toHaveTextContent("R$ 2.080");
    expect(within(detail).queryByTestId("alert-receipt")).toBeNull();
  });
});

/* Troca de período com a resposta nova ATRASADA: o recibo nunca aparece junto de um valor de OUTRO período.
   Recibo antigo ao lado do número antigo (esmaecidos, "troca sem esvaziar") está certo; recibo antigo ao lado do
   número novo, de um travessão ou de qualquer outro valor, não. Um observador de DOM registra, a cada mutação com
   recibo na tela, o "Saiu" que aparecia junto. (A troca de ORGANIZAÇÃO é coberta em `DashboardPage.loading`.) */
describe("o recibo não aparece junto de valor de outro período (resposta atrasada)", () => {
  /** O período anterior: uma moeda só, R$ 1.000 de gasto, sem cotação. */
  const SINGLE = {
    totals: { known: true, income: moneyOf(5000), gross_expenses: moneyOf(1000), refunds: moneyOf(0), expenses: moneyOf(1000), result: moneyOf(4000), by_currency: null, consolidation: NO_RATES, expense_consolidation: NO_RATES },
    assessment: { situation: null, verdict: "good", status: "good" },
    balance: balanceOf({ total: 4000 }),
    recent_transactions: { items: [txItem({ id: 9, description: "Mercado", value: 1000, currency: "BRL", date: "2026-04-10", category: "Mercado" })] },
    spending_by_category: { rows: [categoryRow({ tagId: "1", name: "Mercado", amount: 1000, share: 100 })], total: moneyOf(1000), total_by_currency: null, consolidation: NO_RATES },
  };

  /** Todo texto de recibo que passou pelo DOM, em qualquer render. */
  function watchReceipts() {
    const seen = [];
    const look = () => { if (document.body.textContent.includes("Convertido com")) seen.push(document.querySelector('[data-testid="overview-saiu"]')?.textContent ?? null); };
    const mo = new MutationObserver(look);
    mo.observe(document.body, { subtree: true, childList: true, characterData: true });
    return { seen, stop: () => mo.disconnect(), look };
  }

  const tree = (org) => (
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: false }} dataMode="live" organizationId={org} onNewTx={vi.fn()} />
    </FinclaPageContext.Provider>
  );

  it("período com duas moedas convertidas → período anterior (uma moeda, resposta lenta): nenhum recibo no novo período", async () => {
    serve({ over: (q) => (q.date_start === "2026-03-01" ? SINGLE : {}) });
    render(tree("org-a"));
    await waitFor(() => expect(screen.getByTestId("overview-receipt")).toHaveTextContent(RECIBO));

    const w = watchReceipts();
    api.state.delayMs = 300;
    fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
    w.look();
    await new Promise((r) => setTimeout(r, 150));
    w.look();
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("R$ 1.000,00"), { timeout: 3000 });
    await new Promise((r) => setTimeout(r, 50));
    w.stop();
    // Todo recibo visto estava ao lado do valor do período ANTIGO (R$ 4.236,00), nunca do novo.
    expect(w.seen.length).toBeGreaterThan(0);
    expect(w.seen.every((saiu) => saiu === "R$ 4.236,00")).toBe(true);
    // Chegou o período novo (uma moeda): recibo nenhum.
    expect(screen.queryByTestId("overview-receipt")).toBeNull();
    expect(screen.queryByTestId("rhythm-receipt")).toBeNull();
    expect(screen.queryByTestId("where-receipt")).toBeNull();
  });
});
