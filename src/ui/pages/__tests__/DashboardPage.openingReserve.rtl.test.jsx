/** @vitest-environment jsdom */

import React, { Profiler } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { useDashboardData } from "../../features/dashboard/useDashboardData.js";
import { clearDashboardCache } from "../../features/dashboard/dashboardCache.js";
import { widthBucket, writeHeight } from "../../features/dashboard/dashboardShape.js";
import {
  FAKE_TODAY,
  apiAccountBalance,
  apiBudgetNearLimit,
  apiCategory,
  apiSeries,
  apiTransaction,
  balanceSummary,
  dashboardApi,
  defaultSummary,
} from "../../../test/fakeDashboardApi.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * Carregamento da Visão Geral: dado que ainda não chegou NUNCA aparece como "sem dados".
 * A API é dublada pela rede (MSW) com respostas ADIADAS (promessas que o teste resolve), e um
 * `Profiler` registra a tela a CADA commit — o `act` do RTL esconderia o primeiro quadro, o log não.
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
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(FAKE_TODAY);
  localStorage.clear();
  clearDashboardCache();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const serve = (overrides = {}) => {
  const api = dashboardApi({
    summary: { ...defaultSummary(), total_income: 1000, total_expenses: 400, balance: 600, total_transactions: 3 },
    balanceSummary: balanceSummary(5000),
    orgBalances: {
      as_of: "2026-04-15T12:00:00",
      total: { amount: "5000", currency: "BRL" },
      accounts: [apiAccountBalance({ id: "a1", name: "Conta corrente", balance: 5000 })],
    },
    accounts: [{ id: "a1", name: "Conta corrente", type: "checking", institution: "Banco", include_in_total: true }],
    transactions: [
      apiTransaction({ id: "t1", description: "Mercado", value: 190.4, category: "Alimentação" }),
      apiTransaction({ id: "t2", description: "Ônibus", value: 38.5, category: "Transporte" }),
    ],
    categories: [
      apiCategory({ id: "c-alim", name: "Alimentação", total: 190.4 }),
      apiCategory({ id: "c-trans", name: "Transporte", total: 38.5 }),
    ],
    recurringSeries: [apiSeries({ id: "s1", description: "Aluguel", value: 1200, next_occurrence: "2026-04-20" })],
    ...overrides,
  });
  server.resetHandlers(...api.handlers);
  return api;
};

const baseProps = {
  onNav: vi.fn(),
  stateCtrl: { mounted: true, isMobile: false },
  dataMode: "live",
  organizationId: "org-load",
  declaredMonthlyIncome: 4800,
  onNewTx: vi.fn(),
};

function renderDash() {
  return render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage {...baseProps} />
    </FinclaPageContext.Provider>,
  );
}

describe("linha 'O período começou com saldo' reservada enquanto a leitura dela não volta (merge do pacote 10)", () => {
  it("com o formato guardado dizendo que a linha existe, ela é esqueleto entre o resultado e a barra, não um vão que depois empurra a barra", async () => {
    const { writeShape } = await import("../../features/dashboard/dashboardShape.js");
    writeShape("org-load", { hasOpening: true });
    serve({ balanceAt: { "2026-03-31": balanceSummary(3777.55) }, balanceAtDelayMs: 12000 });
    renderDash();
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 15000 });
    expect(screen.queryByTestId("overview-opening-balance")).toBeNull(); // a leitura ainda não voltou
    const follows = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const skels = [...document.querySelectorAll("[data-testid='dashboard-main-card'] .fincla-skel")]
      .filter((el) => follows(screen.getByTestId("dashboard-headline-resultado"), el) && follows(el, screen.getByTestId("overview-income-bar")));
    expect(skels.length).toBeGreaterThan(0);
  }, 30000);

  it("a leitura do saldo de abertura nem pôde ser ligada (contas ainda por chegar): a linha segue reservada e o formato guardado não muda", async () => {
    const { writeShape, readShape } = await import("../../features/dashboard/dashboardShape.js");
    writeShape("org-load", { hasOpening: true });
    let release;
    const gate = new Promise((r) => { release = r; });
    serve({ balanceAt: { "2026-03-31": balanceSummary(3777.55) }, gates: { accounts: gate } });
    renderDash();
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 15000 });
    const follows = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const skels = [...document.querySelectorAll("[data-testid='dashboard-main-card'] .fincla-skel")]
      .filter((el) => follows(screen.getByTestId("dashboard-headline-resultado"), el) && follows(el, screen.getByTestId("overview-income-bar")));
    expect(skels.length).toBeGreaterThan(0);
    expect(screen.queryByTestId("overview-opening-balance")).toBeNull();
    expect(readShape("org-load").hasOpening).toBe(true); // sem resposta definitiva, o formato não é regravado
    release();
    await waitFor(() => expect(screen.getByTestId("overview-opening-balance")).toBeTruthy(), { timeout: 15000 });
  }, 40000);
});
