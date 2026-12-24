// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAdminMe: vi.fn(),
  getAdminOverview: vi.fn(),
  getAdminUsers: vi.fn(),
  getAdminUser: vi.fn(),
  getAdminOrganizations: vi.fn(),
  getAdminOrganization: vi.fn(),
  getAdminPlans: vi.fn(),
  getAdminUserAudit: vi.fn(),
  changeAdminUserAccess: vi.fn(),
  createAdminAccount: vi.fn(),
  sendAdminPasswordReset: vi.fn(),
  changeAdminBeta: vi.fn(),
  grantAdminCourtesy: vi.fn(),
  endAdminCourtesy: vi.fn(),
  getAdminPlanRequests: vi.fn(),
  requestAdminPlanChange: vi.fn(),
  withdrawAdminPlanChange: vi.fn(),
  cancelAdminRenewal: vi.fn(),
  getAdminCoupons: vi.fn(),
  createAdminCoupon: vi.fn(),
  disableAdminCoupon: vi.fn(),
  retryAdminCouponReprice: vi.fn(),
  getAdminStuckCheckoutAccounts: vi.fn(),
  getAdminUserCheckoutEvents: vi.fn(),
  getAdminCheckoutEvents: vi.fn(),
  getAdminEmailFailures: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  resetPassword: vi.fn(),
  validateResetToken: vi.fn(),
}));

vi.mock("../api/admin", () => ({ getAdminMe: mocks.getAdminMe, getAdminOverview: mocks.getAdminOverview, getAdminUsers: mocks.getAdminUsers, getAdminUser: mocks.getAdminUser, getAdminOrganizations: mocks.getAdminOrganizations, getAdminOrganization: mocks.getAdminOrganization, getAdminPlans: mocks.getAdminPlans, getAdminUserAudit: mocks.getAdminUserAudit, changeAdminUserAccess: mocks.changeAdminUserAccess, createAdminAccount: mocks.createAdminAccount, sendAdminPasswordReset: mocks.sendAdminPasswordReset, changeAdminBeta: mocks.changeAdminBeta, grantAdminCourtesy: mocks.grantAdminCourtesy, endAdminCourtesy: mocks.endAdminCourtesy, getAdminPlanRequests: mocks.getAdminPlanRequests, requestAdminPlanChange: mocks.requestAdminPlanChange, withdrawAdminPlanChange: mocks.withdrawAdminPlanChange, cancelAdminRenewal: mocks.cancelAdminRenewal, getAdminCoupons: mocks.getAdminCoupons, createAdminCoupon: mocks.createAdminCoupon, disableAdminCoupon: mocks.disableAdminCoupon, retryAdminCouponReprice: mocks.retryAdminCouponReprice, getAdminStuckCheckoutAccounts: mocks.getAdminStuckCheckoutAccounts, getAdminUserCheckoutEvents: mocks.getAdminUserCheckoutEvents, getAdminCheckoutEvents: mocks.getAdminCheckoutEvents, getAdminEmailFailures: mocks.getAdminEmailFailures }));
vi.mock("../api/auth", () => ({ login: mocks.login, logout: mocks.logout, resetPassword: mocks.resetPassword, validateResetToken: mocks.validateResetToken }));

import { AdminApp } from "./AdminApp.jsx";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.getAdminOverview.mockResolvedValue({ accounts: 2, organizations: 1, paid_active: 1, past_due: 1, blocked_accounts: 0, password_pending: 0, beta_active: 0, courtesy_active: 0, pending_plan_changes: 0, coupon_reprice_due: 0, coupons_active: 0, recent_accounts: [] });
  mocks.getAdminUsers.mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 });
  mocks.getAdminOrganizations.mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 });
  mocks.getAdminPlans.mockResolvedValue({ items: [] });
  mocks.getAdminCoupons.mockResolvedValue({ items: [] });
  mocks.getAdminStuckCheckoutAccounts.mockResolvedValue({ items: [] });
  mocks.getAdminCheckoutEvents.mockResolvedValue({ items: [] });
  mocks.getAdminEmailFailures.mockResolvedValue({ items: [] });
  mocks.getAdminPlanRequests.mockResolvedValue({ items: [] });
  mocks.getAdminUserAudit.mockResolvedValue({ items: [] });
  mocks.sendAdminPasswordReset.mockResolvedValue({ email_sent: true });
  mocks.changeAdminBeta.mockResolvedValue({ beta_enabled: true });
});

describe("painel do administrador Fincla", () => {
  it("redefine a senha no domínio admin e volta ao login administrativo", async () => {
    window.history.replaceState(null, "", "/?reset_token=admin-reset-token");
    mocks.validateResetToken.mockResolvedValue({ valid: true });
    mocks.resetPassword.mockResolvedValue({ message: "Senha redefinida com sucesso." });

    render(<AdminApp />);
    expect(await screen.findByText("Nova senha")).toBeInTheDocument();
    const [password, confirmation] = screen.getAllByPlaceholderText("••••••••");
    fireEvent.change(password, { target: { value: "NewPassword123!" } });
    fireEvent.change(confirmation, { target: { value: "NewPassword123!" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar nova senha" }));

    expect(await screen.findByText("Senha atualizada")).toBeInTheDocument();
    expect(mocks.resetPassword).toHaveBeenCalledWith("admin-reset-token", "NewPassword123!");
    fireEvent.click(screen.getByRole("button", { name: "Ir para o login" }));
    expect(screen.getByRole("heading", { name: "Entrar no painel" })).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("mostra o painel somente após a API confirmar a permissão administrativa", async () => {
    mocks.login.mockImplementation(async () => {
      localStorage.setItem("auth_token", "admin-token");
    });
    mocks.getAdminMe.mockResolvedValue({
      id: "admin-1",
      email: "aislan.sousamaia@gmail.com",
      is_admin: true,
    });

    render(<AdminApp />);
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "aislan.sousamaia@gmail.com" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "senha-segura" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar no painel" }));

    expect(await screen.findByText("Atenção agora")).toBeInTheDocument();
    expect(mocks.login).toHaveBeenCalledWith("aislan.sousamaia@gmail.com", "senha-segura");
    fireEvent.click(screen.getAllByRole("button", { name: "Sair" })[1]);
    expect(mocks.logout).toHaveBeenCalled();
  });

  it("nas contas recentes, mostra sem acesso a cortesia vencida e mantém o convite pendente à vista", async () => {
    localStorage.setItem("auth_token", "admin-token");
    mocks.getAdminMe.mockResolvedValue({ id: "admin-1", email: "aislan.sousamaia@gmail.com", is_admin: true });
    const suspended = { state: "suspended", reason: "payment_pending" };
    mocks.getAdminOverview.mockResolvedValue({ accounts: 2, organizations: 1, paid_active: 0, past_due: 0, blocked_accounts: 0, password_pending: 1, beta_active: 0, courtesy_active: 0, pending_plan_changes: 0, coupon_reprice_due: 0, coupons_active: 0, recent_accounts: [
      { id: "u1", email: "vencido@example.com", first_name: "Vencido", last_name: null, created_at: "2026-11-23", password_pending: false, blocked_at: null, subscription: { plan: "pro", status: "pending_payment", courtesy_plan: "pro", courtesy_until: "2026-11-30T14:15:22" }, access: suspended },
      { id: "u2", email: "convite@example.com", first_name: "Convite", last_name: null, created_at: "2026-12-22", password_pending: true, blocked_at: null, subscription: { plan: "pro", status: "pending_payment" }, access: suspended },
    ] });

    render(<AdminApp />);
    const lapsed = (await screen.findByText("vencido@example.com")).closest(".admin-recent-row");
    expect(lapsed).toHaveTextContent("Sem acesso");
    expect(lapsed).not.toHaveTextContent("Liberada");
    expect(screen.getByText("convite@example.com").closest(".admin-recent-row")).toHaveTextContent("Convite pendente");
  });

  it("leva o administrador à seção de checkout pelo menu", async () => {
    localStorage.setItem("auth_token", "admin-token");
    mocks.getAdminMe.mockResolvedValue({ id: "admin-1", email: "admin@fincla.com", is_admin: true });

    render(<AdminApp />);
    await screen.findByText("Atenção agora");
    fireEvent.click(screen.getAllByRole("button", { name: "Checkout" })[0]);

    expect(await screen.findByRole("heading", { name: "Checkout" })).toBeInTheDocument();
    expect(screen.getByText("Nenhuma conta aguardando o primeiro pagamento.")).toBeInTheDocument();
    expect(mocks.getAdminStuckCheckoutAccounts).toHaveBeenCalled();
  });

  it("leva o administrador à lista de e-mails que não saíram pelo menu", async () => {
    localStorage.setItem("auth_token", "admin-token");
    mocks.getAdminMe.mockResolvedValue({ id: "admin-1", email: "admin@fincla.com", is_admin: true });

    render(<AdminApp />);
    await screen.findByText("Atenção agora");
    fireEvent.click(screen.getAllByRole("button", { name: "E-mails" })[0]);

    expect(await screen.findByRole("heading", { name: "E-mails que não saíram" })).toBeInTheDocument();
    expect(screen.getByText("Nenhum e-mail falhou nos últimos 90 dias.")).toBeInTheDocument();
    expect(mocks.getAdminEmailFailures).toHaveBeenCalledTimes(1);
  });

  it("nega o painel ao proprietário sem permissão administrativa", async () => {
    mocks.login.mockImplementation(async () => {
      localStorage.setItem("auth_token", "owner-token");
    });
    mocks.getAdminMe.mockRejectedValue({ response: { status: 403 } });

    render(<AdminApp />);
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "owner@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "senha-segura" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar no painel" }));

    expect(await screen.findByText("Esta conta não tem acesso ao painel administrativo.")).toBeInTheDocument();
    expect(screen.queryByText("Atenção agora")).not.toBeInTheDocument();
    await waitFor(() => expect(mocks.logout).toHaveBeenCalled());
  });

  it("leva uma pendência do dashboard ao diretório filtrado e usa o seletor do admin", async () => {
    localStorage.setItem("auth_token", "admin-token");
    mocks.getAdminMe.mockResolvedValue({ id: "admin-1", email: "aislan.sousamaia@gmail.com", is_admin: true });

    render(<AdminApp />);
    fireEvent.click(await screen.findByRole("button", { name: /Assinaturas em atraso/ }));
    await waitFor(() => expect(mocks.getAdminUsers).toHaveBeenCalledWith(expect.objectContaining({ status: "past_due" })));

    fireEvent.click(screen.getByRole("combobox", { name: "Filtrar por atenção" }));
    fireEvent.click(screen.getByRole("option", { name: "Bloqueadas" }));
    await waitFor(() => expect(mocks.getAdminUsers).toHaveBeenCalledWith(expect.objectContaining({ status: "past_due", flag: "blocked" })));
  });

  it("mostra sem acesso a conta com cortesia vencida e sem pagamento, na lista e na ficha", async () => {
    localStorage.setItem("auth_token", "admin-token");
    mocks.getAdminMe.mockResolvedValue({ id: "admin-1", email: "aislan.sousamaia@gmail.com", is_admin: true });
    const subscription = { plan: "pro", status: "pending_payment", billing_cycle: "monthly", gateway_provider: "asaas", current_period_start: null, current_period_end: null, cancel_at_period_end: false, cancelled_at: null, courtesy_plan: "pro", courtesy_until: "2026-11-30T14:15:22.297696" };
    const access = { state: "suspended", reason: "payment_pending" };
    mocks.getAdminUsers.mockResolvedValue({ items: [{ id: "user-9", email: "lead@example.com", first_name: "Lead", last_name: null, blocked_at: null, subscription, access }], total: 1, limit: 20, offset: 0 });
    mocks.getAdminUser.mockResolvedValue({ id: "user-9", email: "lead@example.com", first_name: "Lead", last_name: null, created_at: "2026-11-23", onboarding_completed: true, password_pending: false, blocked_at: null, subscription, access, organizations: [], invoices: [] });

    render(<AdminApp />);
    expect(await screen.findByText("Atenção agora")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Contas" })[0]);
    const row = await screen.findByRole("button", { name: /Lead/ });
    expect(row).toHaveTextContent("Sem acesso");
    expect(row).not.toHaveTextContent("Liberado");
    fireEvent.click(row);
    const reason = await screen.findByText(/cortesia vencida em 30\/11\/2026, aguardando pagamento/);
    expect(reason.closest("dd")).toHaveTextContent(/^Sem acesso cortesia vencida/);
    expect(screen.queryByText("Liberado")).not.toBeInTheDocument();
    // Leaving the card reloads the list, so a block or a courtesy granted there shows up in the row.
    const before = mocks.getAdminUsers.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: /Voltar para contas/ }));
    await waitFor(() => expect(mocks.getAdminUsers.mock.calls.length).toBeGreaterThan(before));
  });

  it("permite pesquisar contas e abrir os detalhes de assinatura", async () => {
    localStorage.setItem("auth_token", "admin-token");
    mocks.getAdminMe.mockResolvedValue({ id: "admin-1", email: "aislan.sousamaia@gmail.com", is_admin: true });
    mocks.getAdminUsers.mockResolvedValue({ items: [{ id: "user-1", email: "cliente@example.com", first_name: "Cliente", last_name: null, subscription: { plan: "pro", status: "active" } }], total: 1, limit: 20, offset: 0 });
    mocks.getAdminUser.mockResolvedValue({ id: "user-1", email: "cliente@example.com", first_name: "Cliente", last_name: null, created_at: "2026-01-01", onboarding_completed: true, password_pending: false, subscription: { plan: "pro", status: "active", billing_cycle: "monthly", gateway_provider: "manual", current_period_start: null, current_period_end: null, cancel_at_period_end: false, cancelled_at: null }, organizations: [], invoices: [] });

    render(<AdminApp />);
    expect(await screen.findByText("Atenção agora")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Contas" })[0]);
    expect(await screen.findByText("cliente@example.com")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Buscar contas"), { target: { value: "cliente" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    await waitFor(() => expect(mocks.getAdminUsers).toHaveBeenCalledWith(expect.objectContaining({ q: "cliente" })));
    fireEvent.click(screen.getByRole("button", { name: /Cliente/ }));
    expect(await screen.findByText("Assinatura")).toBeInTheDocument();
    expect(mocks.getAdminUser).toHaveBeenCalledWith("user-1");
    fireEvent.click(screen.getByRole("button", { name: "Bloquear conta" }));
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Solicitação de suporte" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(mocks.changeAdminUserAccess).toHaveBeenCalledWith("user-1", "block", "Solicitação de suporte"));
    fireEvent.click(screen.getByRole("button", { name: "Enviar link de redefinição" }));
    fireEvent.change(screen.getByLabelText("Motivo", { selector: "textarea#admin-reset-reason" }), { target: { value: "Usuário esqueceu a senha" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar envio" }));
    await waitFor(() => expect(mocks.sendAdminPasswordReset).toHaveBeenCalledWith("user-1", "Usuário esqueceu a senha"));
    fireEvent.click(screen.getByRole("button", { name: "Ativar beta" }));
    fireEvent.change(screen.getByLabelText("Motivo", { selector: "textarea#admin-grant-reason" }), { target: { value: "Acesso para teste" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(mocks.changeAdminBeta).toHaveBeenCalledWith("user-1", true, "Acesso para teste"));
  });

  it("cria conta assistida sem exigir campos opcionais", async () => {
    localStorage.setItem("auth_token", "admin-token");
    mocks.getAdminMe.mockResolvedValue({ id: "admin-1", email: "aislan.sousamaia@gmail.com", is_admin: true });
    mocks.createAdminAccount.mockResolvedValue({ user_id: "user-2", organization_id: "org-2", email_sent: true });
    mocks.getAdminUser.mockResolvedValue({ id: "user-2", email: "nova@example.com", first_name: "Nova", last_name: null, created_at: "2026-01-01", onboarding_completed: true, password_pending: true, blocked_at: null, subscription: null, organizations: [], invoices: [] });

    render(<AdminApp />);
    expect(await screen.findByText("Atenção agora")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Contas" })[0]);
    fireEvent.click(await screen.findByRole("button", { name: "Criar conta" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Nova" } });
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "nova@example.com" } });
    fireEvent.change(screen.getByLabelText("Organização"), { target: { value: "Família Nova" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar e enviar convite" }));
    expect(await screen.findByText("Conta criada e convite a caminho do e-mail (o link vale 3 dias). Se o envio falhar de vez, ele aparece em E-mails.")).toBeInTheDocument();
    expect(mocks.createAdminAccount).toHaveBeenCalledWith(expect.objectContaining({ email: "nova@example.com", first_name: "Nova", organization_name: "Família Nova" }));
    // Someone who never set a password gets the invite again, not a recovery link.
    expect(await screen.findByText(/A pessoa ainda não definiu a senha/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Enviar link de redefinição" })).not.toBeInTheDocument();
    mocks.sendAdminPasswordReset.mockResolvedValueOnce({ email_sent: true, kind: "invite" }).mockResolvedValueOnce({ email_sent: true, kind: "recovery" });
    const resend = async (reason) => {
      fireEvent.click(screen.getByRole("button", { name: "Reenviar convite" }));
      fireEvent.change(screen.getByLabelText("Motivo", { selector: "textarea#admin-reset-reason" }), { target: { value: reason } });
      fireEvent.click(screen.getByRole("button", { name: "Confirmar envio" }));
      await waitFor(() => expect(mocks.sendAdminPasswordReset).toHaveBeenCalledWith("user-2", reason));
    };
    await resend("Não recebeu");
    expect(await screen.findByText("Novo convite a caminho de nova@example.com. O novo link vale 3 dias.")).toBeInTheDocument();
    // The person set a password meanwhile: the backend sent a recovery link, and the notice says so.
    await resend("Pediu de novo");
    expect(await screen.findByText("Link de redefinição a caminho de nova@example.com.")).toBeInTheDocument();
  });

  it("cria conta e organização com a quantidade de dias gratuitos que o admin escolher", async () => {
    localStorage.setItem("auth_token", "admin-token");
    mocks.getAdminMe.mockResolvedValue({ id: "admin-1", email: "aislan.sousamaia@gmail.com", is_admin: true });
    mocks.getAdminPlans.mockResolvedValue({ items: [{ id: "pro", name: "Pro", is_active: true }] });
    mocks.createAdminAccount.mockResolvedValue({
      user_id: "user-3", organization_id: "org-3", email_sent: true,
      initial_access: "courtesy", courtesy_until: "2026-11-03T12:00:00",
    });
    mocks.getAdminUser.mockResolvedValue({
      id: "user-3", email: "cortesia@example.com", first_name: "Cortesia", last_name: null,
      created_at: "2026-10-03", onboarding_completed: true, password_pending: true,
      blocked_at: null, subscription: null, organizations: [], invoices: [],
    });

    render(<AdminApp />);
    fireEvent.click(await screen.findByRole("button", { name: "Criar conta" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Cortesia" } });
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "cortesia@example.com" } });
    fireEvent.change(screen.getByLabelText("Organização"), { target: { value: "Org Cortesia" } });
    fireEvent.click(screen.getByRole("combobox", { name: "Tipo de acesso inicial" }));
    fireEvent.click(screen.getByRole("option", { name: "Cortesia com prazo" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Plano da cortesia" }));
    fireEvent.click(await screen.findByRole("option", { name: "Pro" }));
    const days = screen.getByLabelText("Dias gratuitos");
    fireEvent.change(days, { target: { value: "400" } });
    expect(screen.getByText("Informe de 1 a 365 dias.")).toBeInTheDocument();
    fireEvent.change(days, { target: { value: "17" } });
    expect(screen.getByText(/Acesso gratuito por 17 dias, até/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Criar e enviar convite" }));

    await waitFor(() => expect(mocks.createAdminAccount).toHaveBeenCalledWith(expect.objectContaining({
      email: "cortesia@example.com", organization_name: "Org Cortesia",
      initial_access: "courtesy", courtesy_plan: "pro", courtesy_days: 17,
    })));
    expect(mocks.createAdminAccount.mock.calls.at(-1)[0]).not.toHaveProperty("courtesy_months");
    expect(await screen.findByText(/Cortesia ativa até/)).toBeInTheDocument();
  });

  it("cria conta de teste sem organização, deixando a configuração para o onboarding da pessoa", async () => {
    localStorage.setItem("auth_token", "admin-token");
    mocks.getAdminMe.mockResolvedValue({ id: "admin-1", email: "aislan.sousamaia@gmail.com", is_admin: true });
    mocks.getAdminPlans.mockResolvedValue({ items: [{ id: "pro", name: "Pro", is_active: true }] });
    mocks.createAdminAccount.mockResolvedValue({
      user_id: "user-4", organization_id: null, setup: "self_onboarding", email_sent: true,
      initial_access: "courtesy", courtesy_until: "2026-12-06T12:00:00",
    });
    mocks.getAdminUser.mockResolvedValue({
      id: "user-4", email: "lead@example.com", first_name: "Lead", last_name: null,
      created_at: "2026-11-22", onboarding_completed: false, password_pending: true,
      blocked_at: null, subscription: null, organizations: [], invoices: [],
    });

    render(<AdminApp />);
    fireEvent.click(await screen.findByRole("button", { name: "Criar conta" }));
    expect(screen.getByLabelText("Organização")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("combobox", { name: "Como a conta começa" }));
    fireEvent.click(screen.getByRole("option", { name: "Conta de teste: a pessoa configura" }));
    expect(screen.queryByLabelText("Organização")).toBeNull();
    expect(screen.queryByLabelText(/Renda mensal/)).toBeNull();
    expect(screen.getByText(/ela faz o onboarding completo/)).toBeInTheDocument();
    // A trial starts as a courtesy: the access is already preselected.
    expect(screen.getByRole("combobox", { name: "Tipo de acesso inicial" })).toHaveTextContent("Cortesia com prazo");
    // A trial never starts without a free period.
    fireEvent.click(screen.getByRole("combobox", { name: "Tipo de acesso inicial" }));
    expect(screen.queryByRole("option", { name: "Sem acesso gratuito" })).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: "Cortesia com prazo" }));
    // Back to a ready account, the automatic courtesy is undone (re-picking the same value is no manual choice)…
    fireEvent.click(screen.getByRole("combobox", { name: "Como a conta começa" }));
    fireEvent.click(screen.getByRole("option", { name: "Conta pronta: eu configuro" }));
    expect(screen.getByRole("combobox", { name: "Tipo de acesso inicial" })).toHaveTextContent("Sem acesso gratuito");
    // …and redone when the trial is chosen again.
    fireEvent.click(screen.getByRole("combobox", { name: "Como a conta começa" }));
    fireEvent.click(screen.getByRole("option", { name: "Conta de teste: a pessoa configura" }));
    expect(screen.getByRole("combobox", { name: "Tipo de acesso inicial" })).toHaveTextContent("Cortesia com prazo");
    // A courtesy the admin picks by hand on a ready account stays when switching modes.
    fireEvent.click(screen.getByRole("combobox", { name: "Como a conta começa" }));
    fireEvent.click(screen.getByRole("option", { name: "Conta pronta: eu configuro" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Tipo de acesso inicial" }));
    fireEvent.click(screen.getByRole("option", { name: "Beta sem prazo" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Como a conta começa" }));
    fireEvent.click(screen.getByRole("option", { name: "Conta de teste: a pessoa configura" }));
    expect(screen.getByRole("combobox", { name: "Tipo de acesso inicial" })).toHaveTextContent("Beta sem prazo");
    fireEvent.click(screen.getByRole("combobox", { name: "Tipo de acesso inicial" }));
    fireEvent.click(screen.getByRole("option", { name: "Cortesia com prazo" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Lead" } });
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "lead@example.com" } });
    // The only plan comes preselected (#341): nothing to pick before creating.
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Plano da cortesia" })).toHaveTextContent("Pro"));
    fireEvent.click(screen.getByRole("button", { name: "Criar e enviar convite" }));

    await waitFor(() => expect(mocks.createAdminAccount).toHaveBeenCalled());
    const sent = mocks.createAdminAccount.mock.calls.at(-1)[0];
    expect(sent).toMatchObject({ setup: "self_onboarding", email: "lead@example.com", initial_access: "courtesy", courtesy_plan: "pro", courtesy_days: 14 });
    expect(sent).not.toHaveProperty("organization_name");
    expect(sent).not.toHaveProperty("monthly_income");
    expect(await screen.findByText(/Cortesia ativa até/)).toBeInTheDocument();
  });

  it("mostra mudança paga como pendente sem trocar o plano exibido", async () => {
    localStorage.setItem("auth_token", "admin-token");
    mocks.getAdminMe.mockResolvedValue({ id: "admin-1", email: "aislan.sousamaia@gmail.com", is_admin: true });
    mocks.getAdminUsers.mockResolvedValue({ items: [{ id: "paid-1", email: "paga@example.com", first_name: null, last_name: null, subscription: { plan: "pro", status: "active" } }], total: 1, limit: 20, offset: 0 });
    mocks.getAdminUser.mockResolvedValue({ id: "paid-1", email: "paga@example.com", first_name: null, last_name: null, created_at: "2026-01-01", onboarding_completed: true, password_pending: false, blocked_at: null, organizations: [], invoices: [], subscription: { plan: "pro", status: "active", billing_cycle: "monthly", gateway_provider: "asaas", gateway_subscription_id: "sub_test", current_period_start: "2026-09-01", current_period_end: "2026-11-01", cancel_at_period_end: false, cancelled_at: null, beta_enabled: false, courtesy_plan: null, courtesy_until: null, coupon_reprice_due: true } });
    mocks.getAdminPlanRequests.mockResolvedValue({ items: [{ id: "change-1", current_plan: "pro", target_plan: "essential", target_cycle: "monthly", state: "pending_manual", reason: "Cliente solicitou", created_at: "2026-10-01" }] });

    render(<AdminApp />);
    expect(await screen.findByText("Atenção agora")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Contas" })[0]);
    fireEvent.click(await screen.findByRole("button", { name: /paga@example.com/ }));
    expect(await screen.findByText("Mudança pendente de execução")).toBeInTheDocument();
    expect(screen.getByText(/O plano atual continua ativo/)).toBeInTheDocument();
    expect(screen.getByText("pro", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText("Atualização de preço pendente")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Motivo", { selector: "textarea#admin-reprice-reason" }), { target: { value: "Reprocessar preço" } });
    fireEvent.click(screen.getByRole("button", { name: "Atualizar preço normal" }));
    await waitFor(() => expect(mocks.retryAdminCouponReprice).toHaveBeenCalledWith("paid-1", "Reprocessar preço"));
  });

  it("cria cupom com plano, ciclo, limite e duração definidos pelo administrador", async () => {
    localStorage.setItem("auth_token", "admin-token");
    mocks.getAdminMe.mockResolvedValue({ id: "admin-1", email: "aislan.sousamaia@gmail.com", is_admin: true });
    mocks.createAdminCoupon.mockResolvedValue({ id: "coupon-1", code: "PRIMEIRA10" });
    render(<AdminApp />);
    expect(await screen.findByText("Atenção agora")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Cupons" })[0]);
    fireEvent.click(await screen.findByRole("button", { name: "Criar cupom" }));
    fireEvent.change(screen.getByLabelText("Código"), { target: { value: "primeira10" } });
    fireEvent.change(screen.getByLabelText("Máximo de usos (opcional)"), { target: { value: "30" } });
    fireEvent.change(screen.getByLabelText("Cobranças com desconto"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Campanha de lançamento" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar cupom" }));
    await waitFor(() => expect(mocks.createAdminCoupon).toHaveBeenCalledWith(expect.objectContaining({
      code: "PRIMEIRA10", eligible_plans: ["pro"], eligible_cycles: ["monthly"],
      max_uses: 30, discounted_charges: 2, reason: "Campanha de lançamento",
    })));
  });
});
