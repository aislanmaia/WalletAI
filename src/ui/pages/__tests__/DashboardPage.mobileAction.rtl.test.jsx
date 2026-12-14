/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { FAKE_TODAY, apiAccountBalance, balanceSummary, dashboardApi, defaultSummary } from "../../../test/fakeDashboardApi.js";

import contract from "../../../api/__fixtures__/overview_alerts.example.json";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";

/**
 * Celular: a ação do estado fica logo abaixo da linha do aviso que ela resolve (BUG-02, decisão 11).
 * Fatura que vence hoje (fechada) => ação "Marcar como paga" resolve o aviso "Fatura do Principal vence hoje".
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
  vi.setSystemTime(deviceAheadOfOrg(FAKE_TODAY));
  localStorage.clear();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const PRINCIPAL = { id: 7, public_id: "00000000-0000-4000-8000-000000000007", description: "Principal", brand: "Visa", last4: "4821", currency: "BRL", credit_limit: { amount: "4000.00", currency: "BRL" }, available_limit: { amount: "2000.00", currency: "BRL" }, limit_usage_percent: 50 };
const INVOICE = { month: "2026-04", due_date: "2026-04-15", closing_date: "2026-04-10", status: "closed", is_overdue: false, paid_date: null, total_amount: { amount: "1638.25", currency: "BRL" } };
const [DELIVERY, LAZER] = contract.overview_alerts.alerts;
const above = (n) => ({ ...DELIVERY, id: `${DELIVERY.id}-${n}`, category: { ...DELIVERY.category, tag_id: `tag-${n}`, name: `Extra ${n}` } });

function serve(overrides = {}) {
  const api = dashboardApi({
    summary: { ...defaultSummary(), total_transactions: 3 },
    balanceSummary: balanceSummary(5000),
    orgBalances: { as_of: "2026-04-15T12:00:00", total: { amount: "5000", currency: "BRL" }, accounts: [apiAccountBalance({ id: "a0", name: "Conta corrente", balance: 5000, currency: "BRL" })] },
    accounts: [{ id: "a0", name: "Conta corrente", type: "checking", institution: "Banco", include_in_total: true }],
    cards: [PRINCIPAL],
    closedInvoices: { 7: { "2026-04": INVOICE } },
    ...overrides,
  });
  server.resetHandlers(...api.handlers);
}

async function renderMobile() {
  render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: true }} dataMode="live" organizationId="org-mobile-action" declaredMonthlyIncome={4800} onNewTx={vi.fn()} />
    </FinclaPageContext.Provider>,
  );
  await screen.findByTestId("dashboard-main-card");
}

/** A coluna do card como lista de blocos: cada linha de aviso ("L: texto") e a ação ("ACAO: rótulo"), na ordem da tela. */
const sequence = () => {
  const card = screen.getByTestId("overview-card-right-column");
  return [...card.querySelectorAll("[data-testid=alerts-line], [data-testid=overview-statement-action]")].map((el) =>
    el.dataset.testid === "alerts-line" ? `L: ${el.textContent.replace(/\s+/g, " ").trim()}` : `ACAO: ${el.textContent.trim()}`,
  );
};

describe("celular: a ação do estado logo abaixo do aviso que ela resolve", () => {
  it("aviso já à vista: a ação fica colada nele, com outra linha depois dela", async () => {
    serve({ alerts: [LAZER] });
    await renderMobile();
    await waitFor(() => expect(screen.getAllByTestId("overview-statement-action")).toHaveLength(1));
    await waitFor(() => expect(sequence()[0]).toBe("L: UrgenteFatura do Principal vence hoje"));
    expect(sequence()).toEqual([
      "L: UrgenteFatura do Principal vence hoje",
      "ACAO: Marcar como paga",
      "L: AtençãoLazer em 86% do orçamento",
      expect.stringMatching(/^L: Bom/),
    ]);
  });

  it("aviso que cairia no +N: ele sobe para as 3 linhas, a ação vem logo abaixo e o +N absorve outra", async () => {
    // 3 avisos Urgentes do servidor vêm antes do Lazer (86%): sem a regra, ele seria a 4ª linha e a ação ficaria sem o aviso à vista.
    serve({ cards: [], closedInvoices: {}, alerts: [above(1), above(2), above(3), LAZER] });
    await renderMobile();
    await waitFor(() => expect(sequence()).toContain("ACAO: Ver Lazer →"));
    const seq = sequence();
    expect(seq.slice(0, 4)).toEqual([
      "L: UrgenteExtra 1 passou R$ 140 do limite",
      "L: UrgenteExtra 2 passou R$ 140 do limite",
      "L: AtençãoLazer em 86% do orçamento",
      "ACAO: Ver Lazer →",
    ]);
    expect(screen.getByTestId("alerts-more")).toHaveTextContent("+2 avisos");
  });

  it("sem aviso correspondente (avisos em erro): a ação fica no fim da coluna, fora do bloco de avisos", async () => {
    serve({ alertsMode: "fail" });
    await renderMobile();
    const action = await screen.findByTestId("overview-statement-action");
    const column = screen.getByTestId("overview-card-right-column");
    expect(screen.queryByTestId("alerts-card")).toBeNull();
    expect(column.lastElementChild.contains(action)).toBe(true);
  });
});
