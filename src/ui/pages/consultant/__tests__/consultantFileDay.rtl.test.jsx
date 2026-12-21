// @vitest-environment jsdom
// Nome do arquivo da carteira (SPEC-telas §3.6, F-H4): o dia é o hoje do USUÁRIO (F-H3), nunca o dia UTC do instante.
// Às 22:00 em São Paulo (T22: 13/12 01:00 UTC) o dia UTC já é 13/12; um membro sem fuso próprio numa organização SP vê 12/12.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn(), useSearch: () => ({}) }));
vi.mock("../../../routing/finclaPageContext.jsx", () => ({ useFinclaPages: () => ({ user: { subscription: { status: "active", features: [] } } }) }));
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>, CartesianGrid: () => null, ComposedChart: ({ children }) => <div>{children}</div>,
  LineChart: ({ children }) => <div>{children}</div>, Bar: () => null, Line: () => null, Tooltip: () => null, XAxis: () => null, YAxis: () => null,
}));
vi.mock("@react-pdf/renderer", () => ({ pdf: vi.fn(() => ({ toBlob: async () => new Blob(["pdf"]) })) }));
vi.mock("../../../features/consultant/ConsultantReportPdf.jsx", () => ({ ConsultantReportDoc: () => null }));
vi.mock("../../../../api/organizations", () => ({ getOrganization: vi.fn() }));
vi.mock("../../../../api/consultant", () => ({
  getConsultantClients: vi.fn(),
  getInvestmentsOverview: vi.fn(() => Promise.resolve({ base: {}, clients: [] })),
  getClientsAtRisk: vi.fn(() => Promise.resolve({ clients: [], total: 0 })),
  recomputeClientHealth: vi.fn(),
  evaluateClientWithAi: vi.fn(),
  newEvaluationRequestId: vi.fn(() => "11111111-1111-4111-8111-111111111111"),
  getFinancialHealthIndex: vi.fn(() => Promise.resolve({ index: 70, organizations_count: 1 })),
  getExpensesByCategory: vi.fn(() => Promise.resolve({ total_expenses: 0, categories: [] })),
  getCashFlow: vi.fn(() => Promise.resolve({ monthly_data: [] })),
  getIncomeCommitment: vi.fn(() => Promise.resolve({ monthly_data: [] })),
  getGoalsProgressByType: vi.fn(() => Promise.resolve({ by_type: [], organizations_count: 1 })),
  getTotalCreditCardDebt: vi.fn(() => Promise.resolve({ total_debt: 0, organizations_count: 1 })),
  getConsultantConsolidatedReport: vi.fn(() => Promise.resolve({ total_clients: 0, clients: [] })),
}));

import { pdf } from "@react-pdf/renderer";
import { getOrganization } from "../../../../api/organizations";
import { getConsultantClients } from "../../../../api/consultant";
import { ActiveOrganizationProvider } from "../../../time/ActiveOrganizationProvider.jsx";
import { T22 } from "../../../time/__tests__/instants.js";
import { ConsultantClientsPage } from "../ConsultantClientsPage.jsx";
import { ConsultantInsightsPage } from "../ConsultantInsightsPage.jsx";

const org = { id: "org-1", name: "Casa", timezone: "America/Sao_Paulo", timezone_confirmed: true, today: "2026-12-12" };
const ana = { organization_id: "a", organization_name: "A", client_name: "Ana Beatriz", health: 92, balance: "1000.00", savings_pct: 10, debt_pct: 20, trend: "flat", last_active: "2026-06-28", patrimonio: "5000.00" };

let downloads;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T22);
  downloads = [];
  vi.mocked(getOrganization).mockResolvedValue(org);
  vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [ana] });
  globalThis.URL.createObjectURL = vi.fn(() => "blob:x");
  globalThis.URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click() { downloads.push(this.download); });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const withSession = (user, ui) => render(
  <ActiveOrganizationProvider organizationId="org-1" initialOrganization={org} user={user}>{ui}</ActiveOrganizationProvider>,
);
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

describe("consultant file names carry the user's day", () => {
  it("portfolio CSV: at T22 a member without own zone in an SP organization gets 12/12 (the UTC day would say 13/12)", async () => {
    withSession({ timezone: null }, <ConsultantClientsPage />);
    await settle();
    await waitFor(() => expect(screen.getByText("Ana Beatriz")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Exportar/ }));
    expect(downloads).toEqual(["fincla-consultor-carteira-2026-12-12.csv"]);
  });
  it("portfolio CSV: a Tokyo consultant at T22 gets 13/12", async () => {
    withSession({ timezone: "Asia/Tokyo" }, <ConsultantClientsPage />);
    await settle();
    await waitFor(() => expect(screen.getByText("Ana Beatriz")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Exportar/ }));
    expect(downloads).toEqual(["fincla-consultor-carteira-2026-12-13.csv"]);
  });
  it("consolidated report CSV: same day rule (12/12 for the SP member)", async () => {
    withSession({ timezone: null }, <ConsultantInsightsPage />);
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /Exportar/ }));
    fireEvent.click(screen.getByText("CSV"));
    fireEvent.click(screen.getByRole("button", { name: "Exportar CSV" }));
    await waitFor(() => expect(downloads).toEqual(["fincla-consultor-consolidado-2026-12-12.csv"]));
  });
  it("consolidated report PDF: 'gerado em' is the user's day, in the same day as the file name (12/12 for the SP member, Tokyo 13/12)", async () => {
    for (const [timezone, expected, day] of [[null, "12 de dezembro de 2026", "2026-12-12"], ["Asia/Tokyo", "13 de dezembro de 2026", "2026-12-13"]]) {
      downloads.length = 0;
      vi.mocked(pdf).mockClear();
      const view = withSession({ timezone }, <ConsultantInsightsPage />);
      await settle();
      fireEvent.click(screen.getByRole("button", { name: /Exportar/ }));
      fireEvent.click(screen.getByText("PDF"));
      fireEvent.click(screen.getByRole("button", { name: "Exportar PDF" }));
      await waitFor(() => expect(downloads).toEqual([`fincla-consultor-consolidado-${day}.pdf`]));
      expect(vi.mocked(pdf).mock.calls[0][0].props.data.generatedAt).toBe(expected);
      view.unmount();
    }
  });
});
