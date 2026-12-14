/** @vitest-environment jsdom */
// F-H1 na Visão Geral: o período, o "até hoje" e o ritmo contam do hoje da ORGANIZAÇÃO (aqui 14/04), não do aparelho
// (15/04): o selo dizia "até 14/04" e os números iam até 15/04. A organização vem do provedor real (nada de mock do módulo).
import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { setupServer } from "msw/node";

vi.mock("../../../api/organizations", () => ({ getOrganization: vi.fn() }));
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>, CartesianGrid: () => null, ComposedChart: ({ children }) => <div>{children}</div>,
  Line: () => null, ReferenceLine: () => null, Tooltip: () => null, XAxis: () => null, YAxis: () => null,
}));

import { getOrganization } from "../../../api/organizations";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { ActiveOrganizationProvider } from "../../time/ActiveOrganizationProvider.jsx";
import { FAKE_TODAY, apiAccountBalance, balanceSummary, dashboardApi, defaultSummary } from "../../../test/fakeDashboardApi.js";

const ORG = "org-overview";
const SP = (today) => ({ id: ORG, name: "Casa", timezone: "America/Sao_Paulo", timezone_confirmed: true, today });
const server = setupServer();
let api;
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(FAKE_TODAY); // 15/04/2026 10:00 no aparelho (UTC)
  localStorage.clear();
});
afterEach(() => { server.resetHandlers(); cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

const accounts = [{ id: "a0", name: "Conta", type: "checking", institution: "Banco", include_in_total: true }];
const serve = () => {
  api = dashboardApi({
    summary: { ...defaultSummary(), total_income: 5000, total_expenses: 2700, total_refunds: 0, balance: 2300, total_transactions: 4 },
    summaryUpTo: { ...defaultSummary(), total_income: 200, total_expenses: 1500, total_refunds: 0, balance: -1300, total_transactions: 3 },
    balanceSummary: balanceSummary(5000),
    orgBalances: { as_of: "2026-04-14T12:00:00", total: { amount: "5000", currency: "BRL" }, accounts: [apiAccountBalance({ id: "a0", name: "Conta", balance: 5000 })] },
    accounts,
  });
  server.resetHandlers(...api.handlers);
};
const mount = (today) => {
  vi.mocked(getOrganization).mockResolvedValue(SP(today));
  return render(
    <ActiveOrganizationProvider organizationId={ORG} initialOrganization={SP(today)}>
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: false }} dataMode="live" organizationId={ORG} declaredMonthlyIncome={4800} onNewTx={vi.fn()} />
      </FinclaPageContext.Provider>
    </ActiveOrganizationProvider>,
  );
};

describe("Visão Geral com a organização em 14/04 e o aparelho em 15/04", () => {
  it("o 'até hoje' é pedido até 14/04 (o dia da organização), nunca até 15/04", async () => {
    serve();
    mount("2026-04-14");
    await waitFor(() => expect(api.calls.summaryRanges).toContainEqual(["2026-04-01", "2026-04-14"]));
    expect(api.calls.summaryRanges.some(([, end]) => end === "2026-04-15")).toBe(false);
  });

  it("o período 'Este mês' é o do mês da organização: na virada do mês (31/03 na organização, 01/04 no aparelho) pede março", async () => {
    serve();
    mount("2026-03-31");
    await waitFor(() => expect(api.calls.summaryRanges.length).toBeGreaterThan(0));
    expect(api.calls.summaryRanges.some(([start]) => start === "2026-03-01")).toBe(true);
    expect(api.calls.summaryRanges.some(([start]) => start === "2026-04-01")).toBe(false);
  });

  it("sem o dia da organização a tela espera e não pede nada", async () => {
    serve();
    vi.mocked(getOrganization).mockReturnValue(new Promise(() => {}));
    render(
      <ActiveOrganizationProvider organizationId={ORG} initialOrganization={null}>
        <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
          <DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: false }} dataMode="live" organizationId={ORG} declaredMonthlyIncome={4800} onNewTx={vi.fn()} />
        </FinclaPageContext.Provider>
      </ActiveOrganizationProvider>,
    );
    await new Promise((r) => setTimeout(r, 100));
    expect(api.calls.summary).toBe(0);
    expect(api.calls.summaryRanges).toEqual([]);
  });
});
