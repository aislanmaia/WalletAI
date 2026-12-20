// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const navigate = vi.fn();
let currentParams = { id: "a" };
let currentSearch = {};

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useParams: () => currentParams,
  useSearch: () => currentSearch,
  useRouter: () => undefined,
}));

vi.mock("../../../../api/consultant", () => ({
  getConsultantClients: vi.fn(),
  getConsultantClientProfile: vi.fn().mockResolvedValue({ organization_id: "o", has_profile: false, tags: [] }),
}));

vi.mock("../../../../api/financialHealth", () => ({
  getFinancialHealth: vi.fn(),
}));

vi.mock("../../../../api/analytics", () => ({
  getByCategory: vi.fn(),
  getMonthlyEvolution: vi.fn().mockResolvedValue({ months: [] }),
}));

vi.mock("../../../../api/debts", async (orig) => ({ ...(await orig()), listDebts: vi.fn() }));

vi.mock("../../../data/creditCardsAdapter.js", async (orig) => ({ ...(await orig()), listCreditCardsForUi: vi.fn(async () => ({ cards: [] })) }));
vi.mock("../../../data/goalsAdapter.js", () => ({
  listGoalsForUi: vi.fn(),
  mapGoalToUi: (g) => g,
  formatGoalsApiError: () => "erro",
  createGoalForUi: vi.fn(),
  updateGoalForUi: vi.fn(),
}));

import { getConsultantClients } from "../../../../api/consultant";
import { getFinancialHealth } from "../../../../api/financialHealth";
import { getByCategory } from "../../../../api/analytics";
import { listGoalsForUi } from "../../../data/goalsAdapter.js";
import { listCreditCardsForUi } from "../../../data/creditCardsAdapter.js";
import { listDebts } from "../../../../api/debts";
import apiClient from "../../../../api/client";
import investmentsBase from "../../../../api/__fixtures__/investments/investments_portfolio_base.json";
import debtFixtures from "../../../../api/__fixtures__/debt_family.example.json";
import { ConsultantClientReportPage } from "../ConsultantClientReportPage.jsx";
import { rangeForDashboardPreset } from "../../../features/dashboard/dashboardDateRange.js";

// A organização ATIVA do consultor (a dele, não a do cliente) está em outro dia: o relatório tem de ler o dia do CLIENTE (F-H4).
vi.mock("../../../../api/organizations", () => ({ getOrganization: vi.fn() }));
import { getOrganization } from "../../../../api/organizations";
import { ActiveOrganizationProvider } from "../../../time/ActiveOrganizationProvider.jsx";
const CONSULTANT_ORG = { id: "consultor-org", name: "Consultoria", timezone: "America/Sao_Paulo", timezone_confirmed: true, today: "2026-12-12" };
const renderPage = (activeOrg = CONSULTANT_ORG) => render(
  <ActiveOrganizationProvider organizationId={activeOrg?.id ?? null} initialOrganization={activeOrg}>
    <ConsultantClientReportPage />
  </ActiveOrganizationProvider>,
);

const HEALTH = {
  reference_month: "2026-06-01",
  ativo: 8500, passivo: 1200, patrimonio_liquido: 7300,
  avg_income: 7000, avg_expense: 4500, avg_surplus: 2500,
  income_commitment: 0.64, savings_rate: 0.36, emergency_fund_months: 1.9,
  goals_on_track: 3, goals_total: 5, goal_progress_avg: 42,
  cash_flow_risk: "low", score: 72,
};

function client(over = {}) {
  return {
    organization_id: over.organization_id ?? "a",
    organization_name: over.organization_name ?? "Família Silva",
    client_name: over.client_name ?? "Mariana Costa",
    health: over.health ?? 82,
    balance: over.balance ?? "1200.00",
    savings_pct: over.savings_pct ?? 15,
    debt_pct: over.debt_pct ?? 20,
    trend: over.trend ?? "up",
    last_active: over.last_active ?? "2026-06-28",
    patrimonio: over.patrimonio ?? "50000.00",
    today: over.today ?? "2026-06-28",
  };
}

beforeEach(() => {
  vi.mocked(getOrganization).mockResolvedValue(CONSULTANT_ORG);
  currentParams = { id: "a" };
  currentSearch = {};
  navigate.mockReset();
  vi.mocked(getConsultantClients).mockReset();
  vi.mocked(getFinancialHealth).mockReset();
  vi.mocked(getByCategory).mockReset();
  vi.mocked(listGoalsForUi).mockReset();
  vi.mocked(getFinancialHealth).mockResolvedValue(HEALTH);
  vi.mocked(getByCategory).mockResolvedValue({ categories: [{ tag_name: "Moradia", total: 3000, tag_color: "#0F0F0D" }], total_amount: 3000, period_start: "", period_end: "" });
  vi.mocked(listGoalsForUi).mockResolvedValue([]);
  vi.mocked(listDebts).mockReset();
  vi.mocked(listDebts).mockResolvedValue(JSON.parse(JSON.stringify(debtFixtures.list)));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ConsultantClientReportPage", () => {
  it("mostra o cabeçalho do cliente correspondente ao id da URL", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [client()] });
    renderPage();

    await waitFor(() => expect(screen.getByText("Mariana Costa")).toBeInTheDocument());
    expect(screen.getByText("Período do relatório")).toBeInTheDocument();
    expect(screen.getByText(/Filtra transações e gastos por categoria deste cliente/)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Visão geral" })).toBeInTheDocument();
    expect(screen.getByText("Saudável")).toBeInTheDocument(); // RiskBadge no header (health 82)
    // A aba "Visão geral" consome os reads por-org (metas do /score, donut de by-category).
    await waitFor(() => expect(screen.getByText("3 de 5")).toBeInTheDocument());
    expect(screen.getByText("Para onde vai o dinheiro")).toBeInTheDocument();
  });

  it("?tab=debts abre o relatório direto na aba Dívidas", async () => {
    currentSearch = { tab: "debts" };
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [{ ...client(), currency: "BRL" }] });
    renderPage();
    const tab = await screen.findByRole("tab", { name: "Dívidas" });
    expect(tab).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByText("Parcelas ÷ renda")).toBeInTheDocument(); // the tab writes now (K8): no read-only badge
  });

  it("?tab=investments abre a aba Investimentos com a carteira DO CLIENTE, no hoje dele, sem período", async () => {
    currentSearch = { tab: "investments" };
    const calls = [];
    const original = apiClient.defaults.adapter;
    apiClient.defaults.adapter = async (config) => {
      calls.push({ url: String(config.url), params: config.params });
      return { status: 200, statusText: "", data: JSON.parse(JSON.stringify(investmentsBase)), headers: {}, config };
    };
    try {
      vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [{ ...client(), currency: "BRL" }] });
      renderPage();
      const tab = await screen.findByRole("tab", { name: "Investimentos" });
      expect(tab).toHaveAttribute("aria-selected", "true");
      expect(await screen.findByText("Por instituição")).toBeInTheDocument();
      expect(screen.getByText("Visto em 28/06/2026 · não muda com o período")).toBeInTheDocument();
      const reads = calls.filter((c) => /\/investments$/.test(c.url));
      expect(reads.length).toBeGreaterThan(0);
      expect(reads.every((c) => c.params.organization_id === "a")).toBe(true);
    } finally {
      apiClient.defaults.adapter = original;
    }
  });

  it("valores digitados na conferência do lote não se perdem ao trocar de aba: pergunta antes", async () => {
    currentSearch = { tab: "investments" };
    const xpId = investmentsBase.institutions.find((i) => i.name === "XP Investimentos").account_id;
    const draft = { today: "2026-06-28", client_first_name: "Mariana", rows: [{ account_id: xpId, name: "XP Investimentos", short_name: "XP", currency: "BRL", last_check: null, stale: false, stale_alert: null, question_since: null, prefill: null, pending_answers: [] }] };
    const original = apiClient.defaults.adapter;
    apiClient.defaults.adapter = async (config) => {
      const url = String(config.url);
      const data = /checks\/draft/.test(url) ? draft : /checks\/preview/.test(url) ? { rows: [], complete_count: 0, total_count: 1, gain_by_currency: [], value_of_complete_by_currency: [] } : JSON.parse(JSON.stringify(investmentsBase));
      return { status: 200, statusText: "", data, headers: {}, config };
    };
    try {
      vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [{ ...client(), currency: "BRL" }] });
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "Conferir valores do mês" }));
      fireEvent.change(await screen.findByLabelText("Valor de hoje, XP Investimentos"), { target: { value: "70.000,00" } });
      fireEvent.click(screen.getByRole("tab", { name: "Visão geral" }));
      expect(await screen.findByText("Sair sem salvar?")).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: "Investimentos" })).toHaveAttribute("aria-selected", "true");
      fireEvent.click(screen.getByRole("button", { name: "Continuar conferindo" }));
      expect(screen.getByLabelText("Valor de hoje, XP Investimentos")).toHaveValue("70.000,00");
      fireEvent.click(screen.getByRole("tab", { name: "Visão geral" }));
      fireEvent.click(await screen.findByRole("button", { name: "Sair" }));
      await waitFor(() => expect(screen.getByRole("tab", { name: "Visão geral" })).toHaveAttribute("aria-selected", "true"));
    } finally {
      apiClient.defaults.adapter = original;
    }
  });

  it("cadastro rápido digitado: trocar de aba pergunta “Sair sem cadastrar?” com a cópia do fluxo", async () => {
    currentSearch = { tab: "investments" };
    const original = apiClient.defaults.adapter;
    apiClient.defaults.adapter = async (config) => {
      const url = String(config.url);
      const data = /institution-suggestions/.test(url) ? [] : /organizations/.test(url) ? { base_currency: "BRL" } : JSON.parse(JSON.stringify(investmentsBase));
      return { status: 200, statusText: "", data, headers: {}, config };
    };
    try {
      vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [{ ...client(), currency: "BRL" }] });
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "+ Informar um investimento" }));
      fireEvent.change(await screen.findByLabelText("Onde está o dinheiro?"), { target: { value: "Nubank" } });
      fireEvent.click(screen.getByRole("tab", { name: "Visão geral" }));
      expect(await screen.findByText("Sair sem cadastrar?")).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: "Investimentos" })).toHaveAttribute("aria-selected", "true");
      fireEvent.click(screen.getByRole("button", { name: "Continuar cadastro" }));
      fireEvent.click(screen.getByRole("tab", { name: "Visão geral" }));
      fireEvent.click(await screen.findByRole("button", { name: "Sair" }));
      await waitFor(() => expect(screen.getByRole("tab", { name: "Visão geral" })).toHaveAttribute("aria-selected", "true"));
    } finally {
      apiClient.defaults.adapter = original;
    }
  });

  it("a carteira de investimentos só é lida com a aba aberta", async () => {
    const calls = [];
    const original = apiClient.defaults.adapter;
    apiClient.defaults.adapter = async (config) => { calls.push(String(config.url)); return { status: 200, statusText: "", data: {}, headers: {}, config }; };
    try {
      vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [{ ...client(), currency: "BRL" }] });
      renderPage();
      await waitFor(() => expect(screen.getByText("3 de 5")).toBeInTheDocument());
      expect(calls.some((u) => /\/investments/.test(u))).toBe(false);
    } finally {
      apiClient.defaults.adapter = original;
    }
  });

  it("aba Dívidas: aparece, só busca quando ativa e usa a renda do card Renda mensal", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [{ ...client(), currency: "BRL" }] });
    renderPage();
    const tab = await screen.findByRole("tab", { name: "Dívidas" });
    await waitFor(() => expect(screen.getByText("3 de 5")).toBeInTheDocument());
    expect(listDebts).not.toHaveBeenCalled();
    fireEvent.click(tab);
    expect(await screen.findByText("Parcelas ÷ renda")).toBeInTheDocument(); // the tab writes now (K8): no read-only badge
    expect(listDebts).toHaveBeenCalled();
    expect(vi.mocked(listDebts).mock.calls[0][0]).toBe("a");
    expect(vi.mocked(listDebts).mock.calls[0][1]).toMatchObject({ status: "active" });
    // R$ 4.477,87 ÷ renda mensal 7.000 (HEALTH.avg_income) = 64,0%
    expect(screen.getByText("Parcelas ÷ renda").parentElement.textContent).toContain("64,0%");
    // A linha de Cartões leva à aba Cartões do relatório.
    fireEvent.click((await screen.findByText("vem de Cartões")).closest('[role="row"]'));
    expect(screen.getByRole("tab", { name: "Cartões" })).toHaveAttribute("aria-selected", "true");
  });

  it("card Comprometimento do relatório NÃO leva ≥ mesmo com debt_pct_complete=false (o número é a renda comprometida da saúde)", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [{ ...client(), debt_pct_complete: false }] });
    renderPage();
    await waitFor(() => expect(screen.getByText("64.0%")).toBeInTheDocument());
    expect(screen.queryByText(/≥/)).toBeNull();
    expect(screen.queryByTitle(/Alguma dívida ficou fora da conta/)).toBeNull();
  });

  it("mantém um período próprio no relatório e refaz os agregados ao trocá-lo", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [client()] });
    renderPage();

    await waitFor(() => expect(screen.getByText("Mariana Costa")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Este mês/i }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /^Mês passado/ }));

    const previous = rangeForDashboardPreset("mes_passado", new Date(2026, 5, 28)); // o dia do CLIENTE (28/06), não o do consultor (12/12)
    await waitFor(() => expect(getByCategory).toHaveBeenLastCalledWith("a", {
      dateStart: previous.start,
      dateEnd: previous.end,
      transactionType: "expense",
    }));
  });

  it("não busca a saúde quando o id não é cliente do consultor", async () => {
    currentParams = { id: "zzz" };
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [client()] });
    renderPage();
    await waitFor(() => expect(screen.getByText("Cliente não encontrado")).toBeInTheDocument());
    expect(getFinancialHealth).not.toHaveBeenCalled();
  });

  it("volta para a carteira ao clicar em voltar", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [client()] });
    renderPage();
    await waitFor(() => expect(screen.getByText("Mariana Costa")).toBeInTheDocument());

    screen.getByRole("button", { name: "Clientes" }).click();
    expect(navigate).toHaveBeenCalledWith({ to: "/consultant/clients" });
  });

  it("mostra 'não encontrado' quando o id não é cliente do consultor", async () => {
    currentParams = { id: "zzz" };
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [client()] });
    renderPage();

    await waitFor(() => expect(screen.getByText("Cliente não encontrado")).toBeInTheDocument());
  });

  it("mostra erro quando a carga da carteira falha", async () => {
    vi.mocked(getConsultantClients).mockRejectedValue(new Error("boom"));
    renderPage();

    await waitFor(() => expect(screen.getByText("Não foi possível carregar")).toBeInTheDocument());
  });

  it("o período 'Este mês' vem do dia do CLIENTE (junho), não do da organização ativa do consultor (dezembro)", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [client()] });
    renderPage();
    const june = rangeForDashboardPreset("este_mes", new Date(2026, 5, 28));
    await waitFor(() => expect(getByCategory).toHaveBeenCalledWith("a", { dateStart: june.start, dateEnd: june.end, transactionType: "expense" }));
    expect(vi.mocked(getByCategory).mock.calls.every(([, args]) => args.dateStart.startsWith("2026-06"))).toBe(true);
  });

  it("consultor sem organização ativa: o relatório do cliente ainda abre, com o dia do cliente", async () => {
    vi.mocked(getOrganization).mockRejectedValue(new Error("sem organização"));
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [client()] });
    renderPage(null);
    await waitFor(() => expect(screen.getByText("Mariana Costa")).toBeInTheDocument());
    await waitFor(() => expect(getByCategory).toHaveBeenCalled());
    expect(screen.queryByText(/Carregando/)).toBeNull();
  });

  it("cliente sem `today` (contrato antigo): nada é pedido e o seletor fica carregando, nunca o dia do consultor", async () => {
    const { today: _omit, ...withoutToday } = client();
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [withoutToday] });
    renderPage();
    await waitFor(() => expect(screen.getByText("Mariana Costa")).toBeInTheDocument());
    expect(getByCategory).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(/Carregando/);
  });

  it("aba Cartões: as faturas atuais são lidas com o dia do CLIENTE (09/12), não com o do aparelho (10/12) nem o da organização do consultor (12/12)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T01:00:00Z")); // aparelho (UTC) em 10/12
    try {
      currentSearch = { tab: "cards" };
      vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [client({ today: "2026-12-09" })] });
      renderPage(); // organização ativa do consultor: today 2026-12-12
      await waitFor(() => expect(listCreditCardsForUi).toHaveBeenCalled());
      expect(vi.mocked(listCreditCardsForUi).mock.calls.every(([org, today]) => org === "a" && today === "2026-12-09")).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
