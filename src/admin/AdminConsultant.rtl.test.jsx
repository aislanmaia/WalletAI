// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createAdminAccount: vi.fn(), getAdminPlans: vi.fn(), grantAdminCourtesy: vi.fn(), endAdminCourtesy: vi.fn(),
  getAdminUsers: vi.fn(), getAdminUser: vi.fn(), getAdminUserAudit: vi.fn(), getAdminPlanRequests: vi.fn(),
}));
vi.mock("../api/admin", () => ({ ...mocks, getAdminOrganizations: vi.fn(), getAdminOrganization: vi.fn(), changeAdminUserAccess: vi.fn(), sendAdminPasswordReset: vi.fn(), changeAdminBeta: vi.fn(), requestAdminPlanChange: vi.fn(), withdrawAdminPlanChange: vi.fn(), cancelAdminRenewal: vi.fn(), retryAdminCouponReprice: vi.fn() }));

import { AdminCreateAccount } from "./AdminCreateAccount.jsx";
import { AdminConsultant } from "./AdminConsultant.jsx";
import { AdminDirectory } from "./AdminDirectory.jsx";

const DAY = 24 * 60 * 60 * 1000;
const iso = (ms) => new Date(ms).toISOString().replace("Z", "");
const ai = { period_start: "2026-12-01T00:00:00", resets_at: "2027-01-01T03:00:00", evaluations_used: 4, evaluations_limit: 9, portfolio_summaries_used: 1, portfolio_summaries_limit: 10 };
const client = (n, extra = {}) => ({ organization_id: `o${n}`, organization_name: `Org ${n}`, owner_user_id: `u${n}`, owner_name: `Cliente ${n}`, owner_email: `c${n}@example.com`, created_at: "2026-12-10T15:00:00", password_pending: false, has_access: true, ...extra });
const base = (extra = {}) => ({ status: "trial", access_active: true, plan: "consultant_pro", access_plan: "consultant_pro", courtesy_until: iso(Date.now() + 11.5 * DAY), client_seats: 3, client_seats_source: "courtesy", clients_used: 2, ai, clients: [client(1), client(2, { password_pending: true, has_access: false })], ...extra });

beforeEach(() => { vi.clearAllMocks(); mocks.getAdminPlans.mockResolvedValue({ items: [] }); });
afterEach(cleanup);

async function pickConsultant() {
  fireEvent.click(screen.getByRole("combobox", { name: "Tipo de conta" }));
  fireEvent.click(screen.getByRole("option", { name: "Conta de consultor (teste)" }));
}

describe("criação de conta de consultor (teste)", () => {
  it("mostra só os campos do consultor e envia o payload esperado", async () => {
    mocks.createAdminAccount.mockResolvedValue({ user_id: "u1", account_kind: "consultant_trial", setup: "consultant_trial", client_seats: 4, email_sent: true, courtesy_until: "2027-01-03T12:00:00" });
    const onCreated = vi.fn();
    render(<AdminCreateAccount onCreated={onCreated} onCancel={vi.fn()} />);
    await pickConsultant();
    expect(screen.queryByLabelText("Organização")).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Tipo de acesso inicial" })).toBeNull();
    const email = screen.getByLabelText("E-mail");
    email.focus();
    for (const key of "ana@example.com") {
      fireEvent.change(email, { target: { value: email.value + key } });
      expect(document.activeElement).toBe(email);
    }
    const name = screen.getByLabelText("Nome");
    name.focus();
    for (const key of "Ana") { fireEvent.change(name, { target: { value: name.value + key } }); expect(document.activeElement).toBe(name); }
    const days = screen.getByLabelText("Dias de teste");
    fireEvent.change(days, { target: { value: "3a0" } });
    expect(days.value).toBe("30");
    const seats = screen.getByLabelText("Quantos clientes");
    fireEvent.change(seats, { target: { value: "x7.5" } });
    expect(seats.value).toBe("75");
    fireEvent.change(seats, { target: { value: "101" } });
    expect(screen.getByRole("button", { name: "Criar e enviar convite" })).toBeDisabled();
    fireEvent.change(seats, { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar e enviar convite" }));
    await waitFor(() => expect(mocks.createAdminAccount).toHaveBeenCalled());
    const sent = mocks.createAdminAccount.mock.calls[0][0];
    expect(sent).toEqual({ account_kind: "consultant_trial", email: "ana@example.com", first_name: "Ana", last_name: undefined, courtesy_days: 30, client_seats: 4 });
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ account_kind: "consultant_trial" })));
  });
});

describe("bloco Consultora", () => {
  it("mostra o teste ativo e prorroga com motivo", async () => {
    mocks.grantAdminCourtesy.mockResolvedValue({});
    const onChanged = vi.fn().mockResolvedValue();
    render(<AdminConsultant userId="u9" consultant={base()} courtesyPlan="consultant_pro" onChanged={onChanged} />);
    expect(screen.getByText(/Em teste · vence em 1[12] dias/)).toBeInTheDocument();
    expect(screen.getByText("Consultor (cortesia)")).toBeInTheDocument();
    expect(screen.getByText(/2 de 3 vagas usadas · 1 livre/)).toBeInTheDocument();
    expect(screen.getByText(/Avaliações de cliente: 4 de 9 · Resumos da carteira: 1 de 10 · renova em 01\/01/)).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getByText("Ativo")).toBeInTheDocument();
    expect(within(table).getByText("Cortado")).toBeInTheDocument();
    expect(within(table).getByText("Ainda não")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Prorrogar" }));
    fireEvent.change(screen.getByLabelText("Nova data final"), { target: { value: "2027-02-01" } });
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Mais tempo" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(mocks.grantAdminCourtesy).toHaveBeenCalledWith("u9", "consultant_pro", expect.stringContaining("2027-02-0"), "Mais tempo", 3));
    expect(onChanged).toHaveBeenCalled();
  });

  it("muda vagas só com dígitos e mostra o erro da API", async () => {
    mocks.grantAdminCourtesy.mockRejectedValue({ response: { status: 409, data: { detail: "Ela já tem 2 clientes." } } });
    render(<AdminConsultant userId="u9" consultant={base()} courtesyPlan="consultant_pro" onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Mudar vagas" }));
    const seats = screen.getByLabelText("Quantos clientes");
    expect(seats.value).toBe("3");
    fireEvent.change(seats, { target: { value: "1a" } });
    expect(seats.value).toBe("1");
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Reduzir" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(mocks.grantAdminCourtesy).toHaveBeenCalledWith("u9", "consultant_pro", null, "Reduzir", 1));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("encerra o teste exigindo motivo", async () => {
    mocks.endAdminCourtesy.mockResolvedValue({});
    render(<AdminConsultant userId="u9" consultant={base()} courtesyPlan="consultant_pro" onChanged={vi.fn().mockResolvedValue()} />);
    fireEvent.click(screen.getByRole("button", { name: "Encerrar" }));
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Pediu" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(mocks.endAdminCourtesy).toHaveBeenCalledWith("u9", "Pediu"));
  });

  it("mostra teste encerrado, sem Encerrar nem Mudar vagas", () => {
    render(<AdminConsultant userId="u9" consultant={base({ status: "trial_ended", access_active: false, courtesy_until: "2027-01-03T02:00:00" })} courtesyPlan="consultant_pro" onChanged={vi.fn()} />);
    expect(screen.getByText("Teste encerrado em 02/01")).toBeInTheDocument();
    expect(screen.getByText(/acesso dela está desligado/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Prorrogar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Encerrar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Mudar vagas" })).toBeNull();
  });

  it("libera novo teste depois de encerrado, com novas vagas", async () => {
    mocks.grantAdminCourtesy.mockResolvedValue({});
    render(<AdminConsultant userId="u9" consultant={base({ status: "inactive", access_active: false, courtesy_until: null, client_seats: 10, client_seats_source: "plan" })} courtesyPlan={null} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Liberar novo teste" }));
    fireEvent.change(screen.getByLabelText("Nova data final"), { target: { value: "2027-02-01" } });
    fireEvent.change(screen.getByLabelText("Quantos clientes"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Novo teste" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(mocks.grantAdminCourtesy).toHaveBeenCalledWith("u9", "consultant_pro", expect.stringContaining("2027-02-0"), "Novo teste", 2));
  });

  it("no último dia diz vence hoje (dia do calendário em São Paulo)", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T13:00:00Z"));
    try {
      render(<AdminConsultant userId="u9" consultant={base({ courtesy_until: "2026-12-23T02:59:59" })} courtesyPlan="consultant_pro" onChanged={vi.fn()} />);
      expect(screen.getByText("Em teste · vence hoje (22/12/2026)")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("conta sem plano de consultor não ganha ações de teste", () => {
    render(<AdminConsultant userId="u9" consultant={base({ status: "inactive", plan: "pro", access_active: false, courtesy_until: null })} courtesyPlan={null} onChanged={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Liberar novo teste" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Prorrogar" })).toBeNull();
  });

  it("mostra assinante sem ações de teste", () => {
    render(<AdminConsultant userId="u9" consultant={base({ status: "paid", client_seats_source: "plan", courtesy_until: null })} courtesyPlan="consultant_pro" onChanged={vi.fn()} />);
    expect(screen.getByText("Assinante")).toBeInTheDocument();
  });

  it("mostra beta sem se passar por assinante", () => {
    render(<AdminConsultant userId="u9" consultant={base({ status: "beta", client_seats_source: "plan" })} courtesyPlan="consultant_pro" onChanged={vi.fn()} />);
    expect(screen.getByText("Beta (acesso liberado pelo admin)")).toBeInTheDocument();
    expect(screen.queryByText("Assinante")).toBeNull();
    expect(screen.getByText("Consultor")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Prorrogar" })).toBeNull();
  });
});

describe("diretório de contas", () => {
  beforeEach(() => {
    mocks.getAdminUsers.mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 });
    mocks.getAdminUserAudit.mockResolvedValue({ items: [] });
    mocks.getAdminPlanRequests.mockResolvedValue({ items: [] });
  });

  it("filtra por consultores e consultores em teste", async () => {
    render(<AdminDirectory section="users" />);
    await waitFor(() => expect(mocks.getAdminUsers).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("combobox", { name: "Filtrar por atenção" }));
    fireEvent.click(screen.getByRole("option", { name: "Consultores em teste" }));
    await waitFor(() => expect(mocks.getAdminUsers).toHaveBeenLastCalledWith(expect.objectContaining({ flag: "consultant_trial" })));
    fireEvent.click(screen.getByRole("combobox", { name: "Filtrar por atenção" }));
    fireEvent.click(screen.getByRole("option", { name: "Consultores" }));
    await waitFor(() => expect(mocks.getAdminUsers).toHaveBeenLastCalledWith(expect.objectContaining({ flag: "consultant" })));
  });

  it("mostra o bloco Consultora só para consultores", async () => {
    const detail = { id: "u9", email: "ana@example.com", first_name: "Ana", last_name: null, created_at: "2026-12-01T00:00:00", onboarding_completed: true, password_pending: false, blocked_at: null, subscription: { plan: "consultant_pro", status: "pending_payment", billing_cycle: "monthly", gateway_provider: "asaas", courtesy_plan: "consultant_pro", courtesy_until: iso(Date.now() + 5 * DAY) }, organizations: [], invoices: [] };
    mocks.getAdminUsers.mockResolvedValue({ items: [{ id: "u9", email: "ana@example.com", first_name: "Ana", last_name: null, subscription: { plan: "consultant_pro", status: "pending_payment" } }], total: 1, limit: 20, offset: 0 });
    mocks.getAdminUser.mockResolvedValueOnce({ ...detail, consultant: base() });
    render(<AdminDirectory section="users" />);
    fireEvent.click(await screen.findByRole("button", { name: /Ana/ }));
    expect(await screen.findByRole("heading", { name: "Consultora" })).toBeInTheDocument();
    cleanup();
    mocks.getAdminUser.mockResolvedValueOnce({ ...detail, consultant: null });
    render(<AdminDirectory section="users" />);
    fireEvent.click(await screen.findByRole("button", { name: /Ana/ }));
    await screen.findByText("Assinatura");
    expect(screen.queryByRole("heading", { name: "Consultora" })).toBeNull();
  });
});
