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
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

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

const ZERO = { ...defaultSummary(), total_income: 0, total_expenses: 0, total_refunds: 0, balance: 0, total_transactions: 0, recurring_in_period: null };

/**
 * Estado vazio no padrão novo (SPEC 13b §3): organização sem nenhum dado renderiza A MESMA página, cada bloco no
 * seu estado vazio; nada de tela de boas-vindas à parte.
 */
describe("Visão Geral — organização sem nenhum dado", () => {
  it("conta existe com saldo zero: saldo R$ 0,00 real, frase de 'começou', período sem lançamentos e blocos no estado vazio", async () => {
    api = dashboardApi({
      summary: ZERO,
      balanceSummary: balanceSummary(0),
      orgBalances: { as_of: "2026-04-15T12:00:00", total: { amount: "0", currency: "BRL" }, accounts: [apiAccountBalance({ id: "a0", name: "Conta", balance: 0 })] },
      accounts: [{ id: "a0", name: "Conta", type: "checking", institution: "Banco", include_in_total: true }],
    });
    server.resetHandlers(...api.handlers);
    await renderDash();
    expect(screen.queryByTestId("dashboard-empty-state")).toBeNull();
    expect(screen.getByTestId("dashboard-page")).toBeTruthy();
    expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 0,00");
    expect(screen.getByTestId("overview-statement")).toHaveTextContent("Abril começou com a conta no azul. Bom momento para registrar as primeiras contas do mês.");
    expect(screen.getByTestId("overview-no-activity")).toHaveTextContent("Ainda sem lançamentos neste período.");
    // Sem barra nem ritmo: não há gasto para comparar com o previsto.
    expect(screen.queryByTestId("overview-income-bar")).toBeNull();
    expect(screen.getByText("Desbloqueado com a primeira transação")).toBeTruthy();
  });

  it("sem conta nenhuma: o saldo é travessão (não sabemos), nunca R$ 0,00", async () => {
    api = dashboardApi({ summary: ZERO, balanceSummary: null, orgBalances: { as_of: "2026-04-15T12:00:00", total: { amount: "0", currency: "BRL" }, accounts: [] }, accounts: [] });
    server.resetHandlers(...api.handlers);
    render(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...baseProps} />
      </FinclaPageContext.Provider>,
    );
    expect(await screen.findByTestId("overview-no-activity", {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.queryByTestId("dashboard-empty-state")).toBeNull();
    expect(screen.getByTestId("dashboard-page")).toBeTruthy();
    expect(card()).not.toHaveTextContent("R$ 0,00");
  });
});
