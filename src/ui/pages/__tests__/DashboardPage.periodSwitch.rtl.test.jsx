/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { clearDashboardCache } from "../../features/dashboard/dashboardCache.js";
import { FAKE_TODAY, apiAccountBalance, balanceSummary, dashboardApi, defaultSummary } from "../../../test/fakeDashboardApi.js";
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

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}


const serve = (overrides = {}) => {
  const api = dashboardApi({
    summary: { ...defaultSummary(), total_income: 1000, total_expenses: 400, balance: 600, total_transactions: 3 },
    balanceSummary: balanceSummary(5000),
    orgBalances: { as_of: "2026-04-15T12:00:00", total: { amount: "5000", currency: "BRL" }, accounts: [apiAccountBalance({ id: "a1", name: "Conta corrente", balance: 5000 })] },
    accounts: [{ id: "a1", name: "Conta corrente", type: "checking", institution: "Banco", include_in_total: true }],
    ...overrides,
  });
  server.resetHandlers(...api.handlers);
  return api;
};

/** Esmaecido em 0,55 por ele mesmo ou por um ancestral. */
const dimmed = (el) => {
  for (let n = el; n; n = n.parentElement) if (n.style?.opacity === "0.55") return true;
  return false;
};
const skeletons = () => document.querySelectorAll("[data-phase]");

describe("troca de período: Saldo total, etiqueta e frase do topo (pacote 1)", () => {
  it("o anterior fica esmaecido em 0,55 até o novo chegar; nunca esqueleto na mesma organização", async () => {
    serve();
    render(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: false }} dataMode="live" organizationId="org-switch" declaredMonthlyIncome={4800} onNewTx={vi.fn()} />
      </FinclaPageContext.Provider>,
    );
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    await waitFor(() => expect(screen.getByTestId("overview-statement")).toBeTruthy());
    await new Promise((r) => setTimeout(r, 400));
    const chipBefore = screen.getByTestId("overview-verdict").textContent;
    const phraseBefore = screen.getByTestId("overview-statement").textContent;
    expect(dimmed(screen.getByTestId("overview-balance-BRL"))).toBe(false);

    let release;
    serve({ gate: new Promise((r) => { release = r; }) });
    fireEvent.click(document.querySelector('button[aria-haspopup="dialog"]'));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /Mês passado/ }));
    await waitFor(() => expect(screen.getByTestId("period-dim")).toHaveAttribute("aria-busy", "true"));
    await new Promise((r) => setTimeout(r, 450)); // passa do tempo em que um esqueleto apareceria

    expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("5.000,00");
    expect(dimmed(screen.getByTestId("overview-balance-BRL"))).toBe(true);
    expect(screen.getByTestId("overview-verdict")).toHaveTextContent(chipBefore);
    expect(dimmed(screen.getByTestId("overview-verdict"))).toBe(true);
    expect(screen.getByTestId("overview-statement").textContent).toBe(phraseBefore);
    expect(dimmed(screen.getByTestId("overview-statement"))).toBe(true);
    // BUG-05: a opacidade fica no contêiner, nunca no <p> da animação de entrada (fill both prende a opacidade em 1 no navegador).
    expect(screen.getByTestId("overview-statement").style.opacity).toBe("");
    expect(screen.getByTestId("overview-statement-dim").style.opacity).toBe("0.55");
    expect(skeletons()).toHaveLength(0);
    release();
  });
});
