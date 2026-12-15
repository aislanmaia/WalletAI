/** @vitest-environment jsdom */

/**
 * Relatórios: o card "Dívidas no período" (E30) usa o MESMO recorte dos gráficos (`reportsExportScope`), diz a frase,
 * a legenda e a linha do que ficou sem divisão; some quando não houve pagamento em dívida. A leitura de análise e o
 * cliente de Dívidas são dublês (o limite HTTP); tela, hook e card são reais.
 */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

import split from "../../../api/__fixtures__/debt_paid_split.example.json";

const api = vi.hoisted(() => ({ getDebtPaidSplit: vi.fn() }));
vi.mock("../../../api/debts", async (orig) => ({ ...(await orig()), ...api }));
vi.mock("../../data/reportsAdapter.js", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchReportsAnalytics: () => Promise.resolve({
    monthlyData: [{ mes: "Nov'26", receita: 100, gasto: 40 }],
    drift: { driftData: [], driftColors: {} },
    compositionData: [],
    compositionWindowLabel: null,
    waterfallRows: [],
    velocityDaily: [],
    currencyUnavailable: null,
    byCurrency: [],
  }),
}));
vi.mock("../../../api/recurringSeries", () => ({ listRecurringSeries: vi.fn(() => Promise.resolve({ series: [] })) }));
vi.mock("recharts", () => {
  const passthrough = ({ children }) => <div>{children}</div>;
  const none = () => null;
  return {
    ResponsiveContainer: passthrough, AreaChart: passthrough, BarChart: passthrough, ComposedChart: passthrough,
    PieChart: passthrough, Area: none, Pie: none, Bar: none, Line: none, Cell: none, XAxis: none, YAxis: none,
    CartesianGrid: none, Tooltip: none, ReferenceLine: none,
  };
});

import { clearRequestMemory } from "../../features/cards/model/hooks/requestKey.js";
import { reportsExportScope } from "../../features/export/reportsExport.js";
import { orgTodayModule } from "../../features/cardHub/__tests__/orgTodayMock.js";
import { RelatoriosPage } from "../RelatoriosPage.jsx";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const clone = (x) => JSON.parse(JSON.stringify(x));
const none = { total: null, by_currency: [], consolidation: { target_currency: "BRL", rates: [], unavailable: null } };
const EMPTY = { ...clone(split), interest: none, principal: none, fees: none, total_paid: none, by_debt: [], excluded: [] };

beforeEach(() => { clearRequestMemory(); api.getDebtPaidSplit.mockResolvedValue(clone(split)); });
afterEach(() => { cleanup(); vi.clearAllMocks(); clearRequestMemory(); });

describe.each([["desktop", false], ["celular", true]])("Relatórios (%s) — Dívidas no período", (_name, isMobile) => {
  const page = () => <RelatoriosPage dataMode="live" organizationId="org-1" isMobile={isMobile} />;

  it("pede o período do relatório e mostra frase, legenda e a linha sem divisão", async () => {
    render(page());
    const sentence = await screen.findByTestId("debt-paid-split-sentence");
    expect(sentence.textContent).toBe("Você pagou R$ 5.620,41 em dívidas: R$ 3.178,81 de juros · R$ 2.441,60 abateram a dívida");
    expect(screen.getByText("Dívidas no período")).toBeTruthy();
    expect(screen.getByText("Abateram a dívida")).toBeTruthy();
    expect(screen.getByTestId("debt-paid-split-excluded").textContent).toBe("Parte dos pagamentos sem divisão conhecida (1)");
    const scope = reportsExportScope("6m", orgTodayModule().useOrganizationToday().today);
    expect(api.getDebtPaidSplit).toHaveBeenCalledWith("org-1", { start: scope.dateStart, end: scope.dateEnd });
  });

  it("sem pagamento em dívida no período o card não aparece", async () => {
    api.getDebtPaidSplit.mockResolvedValue(clone(EMPTY));
    render(page());
    await waitFor(() => expect(api.getDebtPaidSplit).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText("Dívidas no período")).toBeNull();
    expect(document.body.textContent).not.toMatch(/em dívidas/);
  });
});

describe("Relatórios — sem dados reais", () => {
  it("sem organização ou em modo de demonstração não pede dívidas", async () => {
    render(<RelatoriosPage dataMode="mock" organizationId={null} />);
    await new Promise((r) => setTimeout(r, 30));
    expect(api.getDebtPaidSplit).not.toHaveBeenCalled();
  });
});
