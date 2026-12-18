// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../api/consultant", () => ({
  getFinancialHealthIndex: vi.fn(),
  getClientsAtRisk: vi.fn(),
  getConsultantClients: vi.fn(),
  getInvestmentsOverview: vi.fn(),
}));

const navigateMock = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigateMock,
}));

vi.mock("../../../routing/finclaPageContext.jsx", () => ({
  useFinclaPages: () => ({ user: { name: "Helena Castro" } }),
}));

import {
  getClientsAtRisk,
  getConsultantClients,
  getFinancialHealthIndex,
  getInvestmentsOverview,
} from "../../../../api/consultant";
import investmentsOverview from "../../../../api/__fixtures__/investments/consultant_investments.json";
import { ConsultantPainelPage } from "../ConsultantPainelPage.jsx";

beforeEach(() => {
  vi.mocked(getInvestmentsOverview).mockResolvedValue(investmentsOverview);
  vi.mocked(getFinancialHealthIndex).mockResolvedValue({
    index: 72,
    balance_score: 80,
    debt_score: 65,
    reserve_score: 70,
    total_income: "50000",
    total_expenses: "32000",
    balance: "18000",
    total_debt: "12000",
    organizations_count: 8,
    period_start: "2026-06-01",
    period_end: "2026-06-30",
    formula_info: "",
  });
  vi.mocked(getClientsAtRisk).mockResolvedValue({
    clients: [
      {
        organization_id: "org-1",
        organization_name: "Org 1",
        client_name: "Diego Albuquerque",
        main_situation: "Gasto maior que a renda",
        current_balance: -1200,
        last_invoice_status: "overdue",
        risk_score: 88,
      },
    ],
    total: 1,
    as_of_date: "2026-06-30",
  });
  vi.mocked(getConsultantClients).mockResolvedValue({
    clients: [
      { organization_id: "org-1", client_name: "Diego Albuquerque", health: 35 },
      { organization_id: "org-2", client_name: "Ana Souza", health: 82 },
    ],
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("<ConsultantPainelPage> (S1 — Painel da base)", () => {
  it("renders the title and the KPI cards from the health-index aggregate", async () => {
    render(<ConsultantPainelPage />);

    // Title "Painel da base" (sans + serif spans).
    expect(screen.getByText("Painel")).toBeInTheDocument();
    expect(screen.getByText("da base")).toBeInTheDocument();

    // KPI labels are present.
    expect(screen.getByText("Clientes ativos")).toBeInTheDocument();
    expect(screen.getByText("Saúde média da base")).toBeInTheDocument();

    // A single aggregate call feeds both real KPIs.
    await waitFor(() => expect(screen.getByText("8")).toBeInTheDocument());
    expect(getFinancialHealthIndex).toHaveBeenCalledTimes(1);

    // health value 72 renders in BOTH the KPI card and the semáforo center;
    // asserting exactly 2 guards the KPI card specifically (a KPI-card
    // regression would drop this to 1).
    expect(screen.getAllByText("72")).toHaveLength(2);

    // Semáforo + "precisam de atenção" render below the KPIs.
    expect(screen.getByText("Semáforo da carteira")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText("Diego Albuquerque")).toBeInTheDocument()
    );
    // count badge is unique to the attention list (1 at-risk of 8 in the base)
    expect(screen.getByText("1 de 8")).toBeInTheDocument();
  });

  it("cliente incerto: selo e texto, nunca o código técnico", async () => {
    vi.mocked(getClientsAtRisk).mockResolvedValue({
      clients: [{
        organization_id: "org-2", organization_name: "Org 2", client_name: "Marta Valente", risk_score: 0, uncertain: true,
        main_situation: "debt_incomplete: conta de dívidas incompleta (piso 20%, limite 70%)", current_balance: 3200,
      }],
      total: 1,
      as_of_date: "2026-06-30",
    });
    const { container } = render(<ConsultantPainelPage />);
    await waitFor(() => expect(screen.getByText("Marta Valente")).toBeInTheDocument());
    expect(screen.getByTestId("uncertain-badge")).toBeInTheDocument();
    expect(container.textContent).not.toContain("debt_incomplete");
  });

  it("B12: 'Investimentos dos clientes' sits between the KPI cards and the attention/semaphore grid", async () => {
    render(<ConsultantPainelPage />);
    const block = await screen.findByRole("region", { name: "Investimentos dos clientes" });
    const kpi = screen.getByText("Patrimônio acompanhado");
    const semaphore = screen.getByText("Semáforo da carteira");
    expect(kpi.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(block.compareDocumentPosition(semaphore) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("B12: an empty base (wallet loaded with no clients) never asks E23 and shows no block", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ clients: [], total: 0 });
    render(<ConsultantPainelPage />);
    await waitFor(() => expect(getConsultantClients).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 30));
    expect(getInvestmentsOverview).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Investimentos dos clientes" })).toBeNull();
    expect(screen.queryByText("Não foi possível carregar os investimentos dos clientes.")).toBeNull();
  });

  it("B12: a failure of the block stays inside the card; the rest of the Painel is intact", async () => {
    vi.mocked(getInvestmentsOverview).mockRejectedValue(new Error("boom"));
    render(<ConsultantPainelPage />);
    expect(await screen.findByText("Não foi possível carregar os investimentos dos clientes.")).toBeInTheDocument();
    expect(screen.getByText("Semáforo da carteira")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Diego Albuquerque")).toBeInTheDocument());
    expect(screen.getByText("Clientes ativos")).toBeInTheDocument();
  });

  it("B12: a row opens the client report on the investments tab; 'Ver todos ›' goes to Clientes", async () => {
    const user = userEvent.setup();
    render(<ConsultantPainelPage />);
    await user.click(await screen.findByRole("link", { name: /^Camila/ }));
    expect(navigateMock).toHaveBeenCalledWith({ to: "/consultant/clients/$id", params: { id: "<id:2>" }, search: { tab: "investments" } });
    await user.click(screen.getByText("Ver todos ›"));
    expect(navigateMock).toHaveBeenLastCalledWith({ to: "/consultant/clients", search: { sort: "investments" } });
  });
});
