/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { FAKE_TODAY, apiAccountBalance, balanceSummary, dashboardApi, defaultSummary } from "../../../test/fakeDashboardApi.js";

import contract from "../../../api/__fixtures__/overview_alerts.example.json";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/** O card principal inteiro é clicável (final-avisos): fora dos botões abre a gaveta, pela regra do "Ver detalhes". */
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
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const [DELIVERY, LAZER] = contract.overview_alerts.alerts;
const onNav = vi.fn();

function serve(overrides = {}) {
  const api = dashboardApi({
    summary: { ...defaultSummary(), total_transactions: 3 },
    balanceSummary: balanceSummary(5000),
    orgBalances: { as_of: "2026-04-15T12:00:00", total: { amount: "5000", currency: "BRL" }, accounts: [apiAccountBalance({ id: "a0", name: "Conta corrente", balance: 5000, currency: "BRL" })] },
    accounts: [{ id: "a0", name: "Conta corrente", type: "checking", institution: "Banco", include_in_total: true }],
    ...overrides,
  });
  server.resetHandlers(...api.handlers);
}

async function renderDash(income = 4800, isMobile = false) {
  onNav.mockClear();
  render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage onNav={onNav} stateCtrl={{ mounted: true, isMobile }} dataMode="live" organizationId="org-card-click" declaredMonthlyIncome={income} onNewTx={vi.fn()} />
    </FinclaPageContext.Provider>,
  );
  await screen.findByTestId("alerts-card", {}, { timeout: 5000 });
}

describe("card principal clicável inteiro", () => {
  it.each([
    ["saldo", "overview-balance-BRL"],
    ["Entrou", "overview-entrou"],
    ["barra da renda", "overview-income-track"],
  ])("2 avisos ou mais: tocar em %s abre a LISTA; o cursor é pointer", async (_, testId) => {
    serve({ alerts: [DELIVERY, LAZER] });
    await renderDash();
    expect(screen.getByTestId("dashboard-main-card")).toHaveStyle({ cursor: "pointer" });
    fireEvent.click(screen.getByTestId(testId));
    const drawer = await screen.findByTestId("alerts-drawer", {}, { timeout: 5000 });
    expect(within(drawer).getAllByTestId("alerts-row").length).toBeGreaterThan(1);
    expect(screen.queryByTestId("alert-detail")).toBeNull();
  });

  it("1 aviso só: tocar no saldo abre o detalhe direto", async () => {
    serve({ alerts: [LAZER] });
    await renderDash(null);
    expect(screen.getAllByTestId("alerts-line")).toHaveLength(1);
    fireEvent.click(screen.getByTestId("overview-balance-BRL"));
    expect(await screen.findByTestId("alert-detail", {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it("os botões internos mantêm a ação própria e não abrem a gaveta", async () => {
    serve({ alerts: [DELIVERY, LAZER] });
    await renderDash();
    fireEvent.click(screen.getByRole("button", { name: "Projeção do mês →" }));
    expect(onNav).toHaveBeenCalledWith("rhythm");
    fireEvent.click(screen.getByRole("button", { name: "O que é a marca na barra" }));
    expect(screen.queryByTestId("alerts-drawer")).toBeNull();
  });

  it("o clique no texto da dica (tooltip) não abre a gaveta", async () => {
    serve({ alerts: [DELIVERY, LAZER] });
    await renderDash();
    fireEvent.click(screen.getByRole("button", { name: "O que é a marca na barra" }));
    fireEvent.click(await screen.findByRole("tooltip", {}, { timeout: 5000 }));
    expect(screen.queryByTestId("alerts-drawer")).toBeNull();
  });

  it("toque dentro da folha do celular (portal) não mexe na gaveta: o detalhe aberto continua o detalhe", async () => {
    serve({ alerts: [DELIVERY, LAZER] });
    await renderDash(4800, true);
    fireEvent.click(screen.getByTestId("overview-balance-BRL"));
    fireEvent.click((await screen.findAllByTestId("alerts-row"))[0]);
    const detail = await screen.findByTestId("alert-detail", {}, { timeout: 5000 });
    fireEvent.click(within(detail).getAllByRole("heading")[0]);
    expect(screen.getByTestId("alert-detail")).toBeInTheDocument();
    expect(screen.queryAllByTestId("alerts-row")).toHaveLength(0);
  });

  it("não há botão dentro de botão no card", async () => {
    serve({ alerts: [DELIVERY, LAZER] });
    await renderDash();
    expect(screen.getByTestId("dashboard-main-card").querySelectorAll("button button")).toHaveLength(0);
  });
});
