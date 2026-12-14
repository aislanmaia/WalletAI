/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { delay, http, HttpResponse } from "msw";
import { DashboardPage } from "../DashboardPage.jsx";
import { BALANCE_TONES, RHYTHM_COLORS } from "../../features/dashboard/overviewTones.js";
import { T } from "../../tokens";
import { writeDashboardCache } from "../../features/dashboard/dashboardCache.js";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import {
  FAKE_TODAY,
  apiAccountBalance,
  apiTransaction,
  apiBudgetNearLimit,
  balanceSummary,
  dashboardApi,
  defaultSummary,
} from "../../../test/fakeDashboardApi.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";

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
  vi.setSystemTime(deviceAheadOfOrg(FAKE_TODAY));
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
const flat = (el) => el.textContent.replace(/\s+/g, " ");

/**
 * Revisão de conjunto, achado 1: UMA regra para "o gasto do mês até hoje" (data <= hoje, líquido).
 * Hoje 15/04, renda R$ 4.800 (previsto até hoje R$ 2.400). Até hoje saíram R$ 1.500; há uma parcela de
 * R$ 1.200 datada em 25/04 (o período inteiro soma R$ 2.700) e o salário de R$ 4.800 só cai em 30/04.
 */
describe("Visão Geral — gasto até hoje (parcela futura não entra)", () => {
  const full = { ...defaultSummary(), total_income: 5000, total_expenses: 2700, total_refunds: 0, balance: 2300, total_transactions: 4 };
  const upTo = { ...defaultSummary(), total_income: 200, total_expenses: 1500, total_refunds: 0, balance: -1300, total_transactions: 3 };

  beforeEach(() => {
    api = dashboardApi({
      summary: full,
      summaryUpTo: upTo,
      balanceSummary: balanceSummary(5000),
      orgBalances: { as_of: "2026-04-15T12:00:00", total: { amount: "5000", currency: "BRL" }, accounts: [apiAccountBalance({ id: "a0", name: "Conta", balance: 5000 })] },
      accounts: [{ id: "a0", name: "Conta", type: "checking", institution: "Banco", include_in_total: true }],
    });
    server.resetHandlers(...api.handlers);
  });

  it("Entrou, Saiu e Resultado, a barra da renda e a frase partem de R$ 1.500, não de R$ 2.700", async () => {
    await renderDash();
    expect(screen.getByTestId("overview-entrou")).toHaveTextContent("R$ 200,00");
    expect(screen.getByTestId("overview-saiu")).toHaveTextContent("R$ 1.500,00");
    expect(screen.getByTestId("overview-resultado")).toHaveTextContent("−R$ 1.300,00");
    expect(flat(screen.getByTestId("overview-income-text"))).toContain("R$ 1.500,00 de R$ 4.800,00 da sua renda");
    // 4.800 x 15/30 = 2.400 previsto: R$ 900 abaixo, não "R$ 300 a mais" (2.700 - 2.400).
    expect(screen.queryByText(/a mais/)).toBeNull();
    expect(screen.getByTestId("overview-statement")).toHaveTextContent("R$ 900 a menos que o previsto até hoje");
  });

  it("a barra preenche 31,25% (1.500 de 4.800), não 56,25% (2.700)", async () => {
    await renderDash();
    expect(screen.getByTestId("overview-income-fill")).toHaveStyle({ width: "31.25%" });
  });
});

describe("Visão Geral — 'não entrou receita' e virada do dia", () => {
  it("achado 2: salário datado em 30/04 existe no período, mas o servidor diz que nada entrou até hoje: a frase de urgência aparece", async () => {
    api = dashboardApi({
      summary: { ...defaultSummary(), total_income: 4800, total_expenses: 512.4, balance: 4287.6, total_transactions: 2 },
      summaryUpTo: { ...defaultSummary(), total_income: 0, total_expenses: 512.4, balance: -512.4, total_transactions: 1 },
      balanceSummary: balanceSummary(-2000),
      orgBalances: { as_of: "2026-04-15T12:00:00", total: { amount: "-2000", currency: "BRL" }, accounts: [apiAccountBalance({ id: "a0", name: "Conta", balance: -2000 })] },
      accounts: [{ id: "a0", name: "Conta", type: "checking", institution: "Banco", include_in_total: true }],
    });
    server.resetHandlers(...api.handlers);
    await renderDash();
    expect(screen.getByTestId("overview-statement")).toHaveTextContent("Sua conta está no vermelho e ainda não entrou receita em abril.");
  });

  it("achado 15: a tela aberta de 30/04 para 01/05 passa a pedir maio, sem a pessoa escolher nada", async () => {
    vi.setSystemTime(deviceAheadOfOrg(new Date(2026, 3, 30, 23, 50, 0)));
    api = dashboardApi({ balanceSummary: balanceSummary(5000) });
    server.resetHandlers(...api.handlers);
    const view = await renderDash();
    expect(api.calls.summaryRanges.some(([a]) => a === "2026-04-01")).toBe(true);
    expect(api.calls.summaryRanges.some(([a]) => a === "2026-05-01")).toBe(false);
    vi.setSystemTime(deviceAheadOfOrg(new Date(2026, 4, 1, 0, 10, 0)));
    view.rerender(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...baseProps} />
      </FinclaPageContext.Provider>,
    );
    await waitFor(() => expect(api.calls.summaryRanges.some(([a, b]) => a === "2026-05-01" && b === "2026-05-31")).toBe(true));
  });
});

describe("Visão Geral — gráfico e cache ligados ao resumo 'até hoje'", () => {
  const full = { ...defaultSummary(), total_income: 5000, total_expenses: 2700, total_refunds: 0, balance: 2300, total_transactions: 4 };
  const upTo = { ...defaultSummary(), total_income: 200, total_expenses: 1500, total_refunds: 0, balance: -1300, total_transactions: 3 };
  const accounts = {
    balanceSummary: balanceSummary(5000),
    orgBalances: { as_of: "2026-04-15T12:00:00", total: { amount: "5000", currency: "BRL" }, accounts: [apiAccountBalance({ id: "a0", name: "Conta", balance: 5000 })] },
    accounts: [{ id: "a0", name: "Conta", type: "checking", institution: "Banco", include_in_total: true }],
  };

  it("o ponto de hoje do gráfico é R$ 1.500 (com a parcela de R$ 1.200 em 25/04 de fora), não R$ 2.700", async () => {
    api = dashboardApi({
      summary: full, summaryUpTo: upTo, ...accounts,
      transactions: [
        apiTransaction({ id: 1, description: "Mercado", value: 500, date: "2026-04-02" }),
        apiTransaction({ id: 2, description: "Aluguel", value: 1000, date: "2026-04-08" }),
        apiTransaction({ id: 3, description: "Parcela", value: 1200, date: "2026-04-25" }),
      ],
    });
    server.resetHandlers(...api.handlers);
    await renderDash();
    await waitFor(() => expect(screen.getByTestId("rhythm-label-spent")).toHaveTextContent("Gasto R$ 1.500"));
  });

  // O cache de ontem traz o "até hoje" de ontem: não pode aparecer hoje, nem por um quadro.
  it("cache gravado ontem: o 'até hoje' de ontem não é mostrado; vale a leitura de hoje", async () => {
    const yesterdayUpTo = { ...upTo, total_expenses: 999, balance: -799 };
    writeDashboardCache("org-overview", "2026-04-01", "2026-04-30", {
      fields: { summary: full, summaryUpTo: { upTo: "2026-04-14", summary: yesterdayUpTo }, dataRange: { start: "2026-04-01", end: "2026-04-30" } },
      token: 0, currency: "BRL",
    });
    let release;
    api = dashboardApi({ summary: full, summaryUpTo: upTo, ...accounts, gates: { summary: new Promise((r) => { release = r; }) } });
    server.resetHandlers(...api.handlers);
    render(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...baseProps} />
      </FinclaPageContext.Provider>,
    );
    await waitFor(() => expect(api.calls.alerts.length).toBeGreaterThan(0));
    expect(document.body.textContent).not.toContain("999,00");
    release();
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("R$ 1.500,00"));
  });
});

