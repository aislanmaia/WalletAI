/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { delay, http, HttpResponse } from "msw";
import { DashboardPage } from "../DashboardPage.jsx";
import { BALANCE_TONES, RHYTHM_COLORS } from "../../features/dashboard/overviewTones.js";
import { T } from "../../tokens";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import {
  FAKE_TODAY,
  apiAccountBalance,
  apiBudgetNearLimit,
  balanceSummary,
  dashboardApi,
  defaultSummary,
} from "../../../test/fakeDashboardApi.js";

/**
 * Card principal e topo da Visão Geral (#369), com a API dublada pela rede (MSW) e o hook de
 * dados REAL. Relógio (só `Date`): 15/04/2026 10:00 — mês de 30 dias, dia 15, ou seja,
 * metade do mês: com renda de R$ 4.800 o previsto até hoje é R$ 2.400.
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
  vi.setSystemTime(FAKE_TODAY);
  localStorage.clear();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const RENDA = 4800;
const PREVISTO_HOJE = 2400;

/** Resumo do período já com o gasto escolhido (a conta do ritmo parte dele). */
const summaryWith = ({ income = 1000, expenses = 400 } = {}) => ({
  ...defaultSummary(),
  total_income: income,
  total_expenses: expenses,
  balance: income - expenses,
  total_transactions: 3,
});

/** Contas do card: `[nome, saldo, moeda?]` — a lista por conta (`GET /balances`) e os metadados (`GET /accounts`). */
function accountsFor(list) {
  return {
    orgBalances: {
      as_of: "2026-04-15T12:00:00",
      total: { amount: String(list.reduce((s, [, b]) => s + b, 0)), currency: "BRL" },
      accounts: list.map(([name, balance, currency = "BRL"], i) =>
        apiAccountBalance({ id: `a${i}`, name, balance, currency }),
      ),
    },
    accounts: list.map(([name], i) => ({ id: `a${i}`, name, type: "checking", institution: "Banco Principal", include_in_total: true })),
  };
}

function serve(overrides = {}) {
  api = dashboardApi({
    summary: summaryWith(),
    balanceSummary: balanceSummary(5000),
    ...accountsFor([["Conta corrente", 4000], ["Poupança", 1000]]),
    ...overrides,
  });
  server.resetHandlers(...api.handlers);
  return api;
}

const onNav = vi.fn();
const onNewTx = vi.fn();
const baseProps = {
  onNav,
  stateCtrl: { mounted: true, isMobile: false },
  dataMode: "live",
  organizationId: "org-overview",
  declaredMonthlyIncome: RENDA,
  onNewTx,
};

async function renderDash(props = {}, user = { first_name: "Rafael" }) {
  const view = render(
    <FinclaPageContext.Provider value={{ pages: {}, user }}>
      <DashboardPage {...baseProps} {...props} />
    </FinclaPageContext.Provider>,
  );
  // O card só tem o saldo quando a lista por conta chegou.
  await waitFor(() => {
    expect(screen.queryByTestId("overview-accounts") ?? screen.queryByTestId("overview-balance-BRL")).toBeTruthy();
    expect(screen.queryByText("Carregando resumo…")).toBeNull();
  });
  await waitFor(() => expect(api.calls.alerts.length).toBeGreaterThan(0));
  // Deixa os sinais de hoje (fatura, receita) assentarem.
  await new Promise((r) => setTimeout(r, 30));
  return view;
}

beforeEach(() => {
  onNav.mockClear();
  onNewTx.mockClear();
});


const card = () => screen.getByTestId("dashboard-main-card");

import { smallTouchTargets } from "../../../test/touchTargets.js";
import { apiSeries } from "../../../test/fakeDashboardApi.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/** Alvos de toque do celular (SPEC 13b 4.1): cada controle das seções da Visão Geral tem 44 px de altura. */
describe("Visão Geral no celular — alvos de toque de 44 px", () => {
  it("'Abrir ritmo', 'Ver todas', 'Detalhes', o '?' da barra e os links dos próximos 14 dias", async () => {
    api = dashboardApi({
      summary: { ...defaultSummary(), total_income: 1000, total_expenses: 400, balance: 600, total_transactions: 3 },
      balanceSummary: balanceSummary(5000),
      orgBalances: { as_of: "2026-04-15T12:00:00", total: { amount: "5000", currency: "BRL" }, accounts: [apiAccountBalance({ id: "a0", name: "Conta", balance: 5000 })] },
      accounts: [{ id: "a0", name: "Conta", type: "checking", institution: "Banco", include_in_total: true }],
      transactions: [{ id: 1, description: "Mercado", type: "expense", value: 400, date: "2026-04-10", status: "confirmed", recurring: false, category: "Alimentação" }],
      categories: [{ tag_id: "t1", tag_name: "Alimentação", tag_label: "Alimentação", tag_color: "#EF4444", total: 400 }],
      recurringSeries: [apiSeries({ id: "s1", description: "Aluguel", value: 900, next_occurrence: "2026-04-20" })],
    });
    server.resetHandlers(...api.handlers);
    const view = await renderDash({ stateCtrl: { mounted: true, isMobile: true } });
    await screen.findByTestId("recent-tx-row", {}, { timeout: 5000 });
    await screen.findByTestId("upcoming-14-days", {}, { timeout: 5000 });
    // Só os controles das seções (o resto da tela tem os testes dos pacotes dele).
    const names = ["Abrir ritmo", "Ver todas", "Detalhes", "O que é a marca na barra", "Ver recorrências", "Ver mais"];
    const small = smallTouchTargets(view.container).filter((n) => names.some((name) => n.startsWith(name)));
    expect(small).toEqual([]);
    // "Ver todas" é um link (abre os Lançamentos do período, aceita Ctrl/Cmd+clique); os outros são botões.
    for (const name of names.slice(0, 4)) expect(screen.getByRole(name === "Ver todas" ? "link" : "button", { name })).toBeTruthy();
    // O link do rodapé dos próximos 14 dias ("Ver recorrências" ou "Ver mais N") também é conferido.
    expect(within(screen.getByTestId("upcoming-14-days")).getAllByRole("button").map((b) => b.style.minHeight)).toEqual(["44px"]);
  });
});
