/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { clearDashboardCache } from "../../features/dashboard/dashboardCache.js";
import { FAKE_TODAY, apiAccountBalance, apiTransaction, apiCategory, balanceSummary, dashboardApi, defaultSummary } from "../../../test/fakeDashboardApi.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * Revisão r2, itens 1 e 2: (1) a reserva das metas de A nunca aparece em B; (2) dado lido ANTES de um salvamento
 * nunca é gravado no cache como se fosse da versão nova.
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

const deferred = () => {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
};

const metas = (name) => ({
  totals: [{ currency: "BRL", amount: 400 }],
  by_account: [{ account_id: "a1", currency: "BRL", amount: 400 }],
  by_goal: [{ goal_id: "g1", name, currency: "BRL", amount: 400 }],
});

const serve = (overrides = {}) => {
  const api = dashboardApi({
    summary: { ...defaultSummary(), total_income: 1000, total_expenses: 400, balance: 600, total_transactions: 3 },
    balanceSummary: balanceSummary(5000, { consolidation: { target_currency: "BRL", rates: [], unavailable: null } }),
    orgBalances: { as_of: "2026-04-15T12:00:00", total: { amount: "5000", currency: "BRL" }, accounts: [apiAccountBalance({ id: "a1", name: "Conta corrente", balance: 5000 })] },
    accounts: [{ id: "a1", name: "Conta corrente", type: "checking", institution: "Banco", include_in_total: true }],
    transactions: [apiTransaction({ id: "t1", description: "Mercado", value: 190.4, category: "Alimentação" })],
    categories: [apiCategory({ id: "c-alim", name: "Alimentação", total: 190.4 })],
    ...overrides,
  });
  server.resetHandlers(...api.handlers);
  return api;
};

const tree = (org, token = 0) => (
  <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
    <DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: false }} dataMode="live" organizationId={org} declaredMonthlyIncome={4800} onNewTx={vi.fn()} transactionsRefreshToken={token} />
  </FinclaPageContext.Provider>
);

describe("reserva das metas na troca de organização (r2-1)", () => {
  it("A tem a meta 'Viagem Zeta'; trocando para B com a reserva adiada, em NENHUM render aparece 'Viagem Zeta'", async () => {
    serve({ reserved: metas("Viagem Zeta") });
    const view = render(tree("org-a"));
    await screen.findByText(/Viagem Zeta/, {}, { timeout: 8000 });

    const seen = [];
    const obs = new MutationObserver(() => seen.push(document.body.textContent));
    obs.observe(document.body, { subtree: true, childList: true, characterData: true });
    const reserved = deferred();
    serve({ reserved: metas("Outra meta"), gates: { reserved: reserved.promise } });
    view.rerender(tree("org-b"));
    seen.push(document.body.textContent);
    await new Promise((r) => setTimeout(r, 400));
    seen.push(document.body.textContent);
    obs.disconnect();
    expect(seen.filter((t) => t.includes("Viagem Zeta"))).toEqual([]);
    reserved.resolve();
    await screen.findByText(/Outra meta/, {}, { timeout: 8000 });
    expect(screen.queryByText(/Viagem Zeta/)).toBeNull();
  }, 30000);
});

describe("cache gravado com a versão em que o dado foi LIDO (r2-2)", () => {
  it("salvar com a tela montada, sair antes de a recarga terminar e voltar: o dado volta esmaecido e com aria-busy, nunca como atual", async () => {
    serve();
    const first = render(tree("org-t", 0));
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 8000 });
    await new Promise((r) => setTimeout(r, 300));

    // Salva uma transação (token sobe) com a recarga travada, e a pessoa sai antes de ela terminar.
    serve({ gate: deferred().promise });
    first.rerender(tree("org-t", 1));
    await new Promise((r) => setTimeout(r, 100));
    first.unmount();

    serve({ gate: deferred().promise });
    render(tree("org-t", 1));
    expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"); // o que havia
    const dim = screen.getByTestId("period-dim");
    expect(dim).toHaveAttribute("aria-busy", "true");
    expect(dim.style.opacity).toBe("0.55");
  }, 30000);
});
