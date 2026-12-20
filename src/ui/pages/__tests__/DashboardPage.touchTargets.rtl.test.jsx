/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { clearDashboardCache } from "../../features/dashboard/dashboardCache.js";
import { categoryRow, money } from "../../../test/fakeOverviewApi.js";
import { APRIL_TODAY as FAKE_TODAY, balanceOf, periodApi, txItem, upcomingItem } from "../../../test/fakeOverviewScreenB.js";
import { smallTouchTargets } from "../../../test/touchTargets.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * Card principal e topo da Visão Geral (#369), com a API dublada pela rede (MSW) e o hook de dados REAL.
 * Relógio (só `Date`): 15/04/2026 10:00.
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

/** Alvos de toque do celular (SPEC 13b 4.1): cada controle das seções da Visão Geral tem 44 px de altura. */
describe("Visão Geral no celular — alvos de toque de 44 px", () => {
  it("'Abrir ritmo', 'Ver todas', 'Detalhes', o '?' da barra e os links dos próximos 14 dias", async () => {
    const api = periodApi({
      totalIncome: 1000,
      spent: 400,
      declaredIncome: 4800,
      over: {
        balance: balanceOf({ accounts: [{ id: "a0", name: "Conta", institution: "Banco", balance: 5000 }] }),
        recent_transactions: { items: [txItem({ id: 1, description: "Mercado", value: 400, category: "Alimentação", color: "#EF4444" })] },
        spending_by_category: { rows: [categoryRow({ tagId: "t1", name: "Alimentação", amount: 400, color: "#EF4444", share: 100 })], total: money(400), total_by_currency: null, budgets_apply: false },
        upcoming_recurring: { items: [upcomingItem({ id: "s1", description: "Aluguel", value: 900, date: "2026-04-20" })], total_by_currency: [money(900)] },
      },
    });
    server.resetHandlers(...api.handlers);
    const view = render(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: true }} dataMode="live" organizationId="org-overview" onNewTx={vi.fn()} />
      </FinclaPageContext.Provider>,
    );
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
