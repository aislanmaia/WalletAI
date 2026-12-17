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
import { overviewApi, overviewForPeriod } from "../../../test/fakeOverviewApi.js";

const FAKE_TODAY = new Date(2026, 3, 15, 10, 0, 0); // 15/04/2026 no aparelho
const ORG = "org-overview";
const SP = (today) => ({ id: ORG, name: "Casa", timezone: "America/Sao_Paulo", timezone_confirmed: true, base_currency: "BRL", today });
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

const serve = (today = "2026-04-14", start = "2026-04-01", end = "2026-04-30") => {
  api = overviewApi({ respond: (q) => overviewForPeriod({ today, start: q.date_start ?? start, end: q.date_end ?? end, over: { organization_id: ORG } }) });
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
  it("pede o mês da organização (01/04 a 30/04) numa chamada só, e a tela mostra o 'até hoje' que o servidor devolveu (14/04), nunca 15/04", async () => {
    serve("2026-04-14");
    mount("2026-04-14");
    await waitFor(() => expect(api.calls.overview.length).toBeGreaterThan(0));
    expect(api.calls.overview[0]).toMatchObject({ organization_id: ORG, date_start: "2026-04-01", date_end: "2026-04-30" });
    await waitFor(() => expect(screen.getByTestId("overview-entrou").textContent).not.toBe("—"));
    expect(api.calls.overview.every((q) => q.date_end !== "2026-04-15" && q.date_start !== "2026-04-15")).toBe(true);
    expect(api.calls.overview).toHaveLength(1);
    expect(screen.getAllByText(/14\/04/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/até 15\/04/)).toBeNull();
  });

  it("o período 'Este mês' é o do mês da organização: na virada do mês (31/03 na organização, 01/04 no aparelho) pede março", async () => {
    serve("2026-03-31", "2026-03-01", "2026-03-31");
    mount("2026-03-31");
    await waitFor(() => expect(api.calls.overview.length).toBeGreaterThan(0));
    expect(api.calls.overview.some((q) => q.date_start === "2026-03-01" && q.date_end === "2026-03-31")).toBe(true);
    expect(api.calls.overview.some((q) => q.date_start === "2026-04-01")).toBe(false);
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
    expect(api.calls.overview).toEqual([]);
  });
});
