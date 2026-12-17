/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("../../api/oauthConsent", async () => {
  const actual = await vi.importActual("../../api/oauthConsent");
  return { ...actual, getOAuthConsent: vi.fn(), decideOAuthConsent: vi.fn(), oauthConsentErrorCode: vi.fn() };
});

import { decideOAuthConsent, getOAuthConsent, oauthConsentErrorCode } from "../../api/oauthConsent";
import { OAuthConsentPage } from "./OAuthConsentPage.jsx";

const CONSENT = {
  req: "req-1",
  client_id: "fcl_client_1",
  client_name: "Claude",
  return_domain: "claude.ai",
  scopes: ["fincla.read", "offline_access"],
  expires_at: "2026-12-05T12:10:00",
  organizations: [
    { id: "org-1", name: "Finanças pessoais", role: "owner", base_currency: "BRL" },
    { id: "org-2", name: "Casa da família", role: "member", base_currency: "BRL" },
  ],
  can_choose_portfolio: false,
  terms_version: "connector-terms-v1",
};

const session = { user: { email: "voce@email.com" }, signOut: vi.fn() };
const assign = vi.fn();
const original = window.location;

beforeEach(() => {
  vi.mocked(getOAuthConsent).mockReset().mockResolvedValue(CONSENT);
  vi.mocked(decideOAuthConsent).mockReset().mockResolvedValue({ redirect_url: "https://claude.ai/cb?code=abc&state=xyz" });
  vi.mocked(oauthConsentErrorCode).mockReset().mockReturnValue(undefined);
  assign.mockReset();
  session.signOut.mockReset();
  Object.defineProperty(window, "location", { configurable: true, value: { ...original, assign } });
});
afterEach(() => {
  cleanup();
  Object.defineProperty(window, "location", { configurable: true, value: original });
});

describe("OAuthConsentPage", () => {
  it("shows the app name, the return domain and the eligible organizations", async () => {
    render(<OAuthConsentPage req="req-1" session={session} />);
    expect(await screen.findByRole("heading", { name: "Permitir que o Claude leia seu Fincla?" })).toBeInTheDocument();
    expect(getOAuthConsent).toHaveBeenCalledWith("req-1");
    expect(screen.getByText("claude.ai")).toBeInTheDocument();
    expect(screen.getByLabelText("Incluir Finanças pessoais")).toBeChecked();
    expect(screen.getByLabelText("Incluir Casa da família")).not.toBeChecked();
    expect(screen.getByText("Só ver")).toBeInTheDocument();
    expect(screen.getByText("voce@email.com ·", { exact: false })).toBeInTheDocument();
  });

  it("approves with the selected orgs and terms version, then navigates to redirect_url", async () => {
    render(<OAuthConsentPage req="req-1" session={session} />);
    const allow = await screen.findByRole("button", { name: /Permitir e voltar/ });
    expect(allow).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Incluir Casa da família"));
    fireEvent.click(screen.getByLabelText(/Li e concordo/));
    expect(allow).toBeEnabled();
    fireEvent.click(allow);
    fireEvent.click(allow);
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://claude.ai/cb?code=abc&state=xyz"));
    expect(decideOAuthConsent).toHaveBeenCalledTimes(1);
    expect(decideOAuthConsent).toHaveBeenCalledWith({
      req: "req-1",
      decision: "allow",
      organization_ids: ["org-1", "org-2"],
      accepted_terms_version: "connector-terms-v1",
      allow_write: false,
      portfolio_scope: false,
    });
    expect(screen.getByRole("link", { name: "Abrir claude.ai" })).toHaveAttribute("href", "https://claude.ai/cb?code=abc&state=xyz");
  });

  it("does not allow without any organization", async () => {
    render(<OAuthConsentPage req="req-1" session={session} />);
    const allow = await screen.findByRole("button", { name: /Permitir e voltar/ });
    fireEvent.click(screen.getByLabelText(/Li e concordo/));
    fireEvent.click(screen.getByLabelText("Incluir Finanças pessoais"));
    expect(allow).toBeDisabled();
  });

  it("denies with Cancel and navigates to the access_denied redirect", async () => {
    vi.mocked(decideOAuthConsent).mockResolvedValue({ redirect_url: "https://claude.ai/cb?error=access_denied&state=xyz" });
    render(<OAuthConsentPage req="req-1" session={session} />);
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://claude.ai/cb?error=access_denied&state=xyz"));
    expect(decideOAuthConsent).toHaveBeenCalledWith({ req: "req-1", decision: "deny" });
  });

  it("keeps the form and shows a message when the decision fails without a known code", async () => {
    vi.mocked(decideOAuthConsent).mockRejectedValue(new Error("network"));
    render(<OAuthConsentPage req="req-1" session={session} />);
    fireEvent.click(await screen.findByLabelText(/Li e concordo/));
    fireEvent.click(screen.getByRole("button", { name: /Permitir e voltar/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível concluir agora");
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeEnabled();
  });

  it.each([
    ["consent_request_not_found", "Link inválido"],
    ["consent_request_expired", "Este pedido expirou"],
    ["consent_request_already_decided", "Este pedido já foi respondido"],
    ["consent_no_eligible_organization", "Você não tem organização para conectar"],
    ["consent_scope_not_allowed", "Este pedido pede mais do que o Fincla permite hoje"],
  ])("maps %s to its state", async (code, title) => {
    vi.mocked(getOAuthConsent).mockRejectedValue(new Error(code));
    vi.mocked(oauthConsentErrorCode).mockReturnValue(code);
    render(<OAuthConsentPage req="req-1" session={session} />);
    expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir para o Fincla" })).toBeInTheDocument();
  });

  it("shows the expired state when the decision itself is refused as expired", async () => {
    vi.mocked(decideOAuthConsent).mockRejectedValue(new Error("gone"));
    vi.mocked(oauthConsentErrorCode).mockReturnValue("consent_request_expired");
    render(<OAuthConsentPage req="req-1" session={session} />);
    fireEvent.click(await screen.findByLabelText(/Li e concordo/));
    fireEvent.click(screen.getByRole("button", { name: /Permitir e voltar/ }));
    expect(await screen.findByRole("heading", { name: "Este pedido expirou" })).toBeInTheDocument();
  });

  it("shows an invalid-link state without calling the API when req is missing", () => {
    render(<OAuthConsentPage req="" session={session} />);
    expect(screen.getByRole("heading", { name: "Link inválido" })).toBeInTheDocument();
    expect(getOAuthConsent).not.toHaveBeenCalled();
  });

  it("offers a retry on a generic load failure", async () => {
    vi.mocked(getOAuthConsent).mockRejectedValueOnce(new Error("ERR_NETWORK"));
    render(<OAuthConsentPage req="req-1" session={session} />);
    expect(await screen.findByRole("heading", { name: "Não foi possível carregar o pedido" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("heading", { name: /Permitir que o Claude/ })).toBeInTheDocument();
  });

  describe("write permission", () => {
    const WITH_WRITE = { ...CONSENT, scopes: ["fincla.read", "fincla.write", "offline_access"] };

    it("offers the write switch, OFF, when the app asked only to read (write_available true)", async () => {
      vi.mocked(getOAuthConsent).mockResolvedValue({ ...CONSENT, write_available: true });
      render(<OAuthConsentPage req="req-1" session={session} />);
      await screen.findByRole("heading", { name: /Permitir que o Claude/ });
      expect(screen.getByRole("switch", { name: "Criar e editar lançamentos" })).not.toBeChecked();
      expect(screen.queryByText(/este app pediu só leitura/)).toBeNull();
    });

    it("sends allow_write true for a read-only request when the switch is on", async () => {
      vi.mocked(getOAuthConsent).mockResolvedValue({ ...CONSENT, write_available: true });
      render(<OAuthConsentPage req="req-1" session={session} />);
      fireEvent.click(await screen.findByRole("switch", { name: "Criar e editar lançamentos" }));
      fireEvent.click(screen.getByLabelText("Incluir Casa da família"));
      fireEvent.click(screen.getByLabelText(/Li e concordo/));
      fireEvent.click(screen.getByRole("button", { name: /Permitir e voltar/ }));
      await waitFor(() => expect(decideOAuthConsent).toHaveBeenCalled());
      expect(vi.mocked(decideOAuthConsent).mock.calls[0][0].allow_write).toBe(true);
    });

    it("falls back to the asked scopes on an old backend (no write_available)", async () => {
      render(<OAuthConsentPage req="req-1" session={session} />);
      await screen.findByRole("heading", { name: /Permitir que o Claude/ });
      expect(screen.getByText(/este app pediu só leitura/)).toBeInTheDocument();
      expect(screen.queryByRole("switch", { name: "Criar e editar lançamentos" })).toBeNull();
    });

    it("offers write OFF by default and sends allow_write false", async () => {
      vi.mocked(getOAuthConsent).mockResolvedValue(WITH_WRITE);
      render(<OAuthConsentPage req="req-1" session={session} />);
      const toggle = await screen.findByRole("switch", { name: "Criar e editar lançamentos" });
      expect(toggle).not.toBeChecked();
      expect(screen.getByRole("heading", { name: "Permitir que o Claude acesse seu Fincla?" })).toBeInTheDocument();
      expect(screen.getByText(/O app poderá registrar e corrigir lançamentos, dívidas, orçamentos e metas/)).toBeInTheDocument();
      expect(screen.getByText("Só ver")).toBeInTheDocument();
      fireEvent.click(screen.getByLabelText(/Li e concordo/));
      fireEvent.click(screen.getByRole("button", { name: /Permitir e voltar/ }));
      await waitFor(() => expect(decideOAuthConsent).toHaveBeenCalled());
      expect(vi.mocked(decideOAuthConsent).mock.calls[0][0].allow_write).toBe(false);
    });

    it("sends allow_write true when the switch is on", async () => {
      vi.mocked(getOAuthConsent).mockResolvedValue(WITH_WRITE);
      render(<OAuthConsentPage req="req-1" session={session} />);
      fireEvent.click(await screen.findByRole("switch", { name: "Criar e editar lançamentos" }));
      fireEvent.click(screen.getByLabelText(/Li e concordo/));
      fireEvent.click(screen.getByRole("button", { name: /Permitir e voltar/ }));
      await waitFor(() => expect(decideOAuthConsent).toHaveBeenCalled());
      expect(vi.mocked(decideOAuthConsent).mock.calls[0][0].allow_write).toBe(true);
    });
  });

  describe("portfolio", () => {
    const WITH_PORTFOLIO = { ...CONSENT, can_choose_portfolio: true, portfolio_clients_count: 12, scopes: ["fincla.read", "fincla.write", "offline_access"] };
    const LABEL = "Incluir Minha carteira de clientes (12 clientes)";

    it("offers the portfolio only when can_choose_portfolio", async () => {
      render(<OAuthConsentPage req="req-1" session={session} />);
      await screen.findByRole("heading", { name: /Permitir que o Claude/ });
      expect(screen.queryByText(/Minha carteira de clientes/)).toBeNull();
      cleanup();
      vi.mocked(getOAuthConsent).mockResolvedValue(WITH_PORTFOLIO);
      render(<OAuthConsentPage req="req-1" session={session} />);
      expect(await screen.findByLabelText(LABEL)).not.toBeChecked();
      expect(screen.getByText(/só para leitura/)).toBeInTheDocument();
    });

    it("sends portfolio_scope false by default", async () => {
      vi.mocked(getOAuthConsent).mockResolvedValue(WITH_PORTFOLIO);
      render(<OAuthConsentPage req="req-1" session={session} />);
      await screen.findByLabelText(LABEL);
      fireEvent.click(screen.getByLabelText(/Li e concordo/));
      fireEvent.click(screen.getByRole("button", { name: /Permitir e voltar/ }));
      await waitFor(() => expect(decideOAuthConsent).toHaveBeenCalled());
      expect(vi.mocked(decideOAuthConsent).mock.calls[0][0].portfolio_scope).toBe(false);
    });

    it("turns write off and unavailable when the portfolio is on", async () => {
      vi.mocked(getOAuthConsent).mockResolvedValue(WITH_PORTFOLIO);
      render(<OAuthConsentPage req="req-1" session={session} />);
      const write = await screen.findByRole("switch", { name: "Criar e editar lançamentos" });
      fireEvent.click(write);
      expect(write).toBeChecked();
      fireEvent.click(screen.getByLabelText(LABEL));
      expect(write).not.toBeChecked();
      expect(write).toBeDisabled();
      expect(screen.getByText("A carteira é só leitura")).toBeInTheDocument();
    });

    it("allows a portfolio-only connection and sends portfolio_scope true without write", async () => {
      vi.mocked(getOAuthConsent).mockResolvedValue(WITH_PORTFOLIO);
      render(<OAuthConsentPage req="req-1" session={session} />);
      await screen.findByLabelText(LABEL);
      fireEvent.click(screen.getByLabelText("Incluir Finanças pessoais"));
      fireEvent.click(screen.getByLabelText(/Li e concordo/));
      const allow = screen.getByRole("button", { name: /Permitir e voltar/ });
      expect(allow).toBeDisabled();
      fireEvent.click(screen.getByLabelText(LABEL));
      expect(allow).toBeEnabled();
      fireEvent.click(allow);
      await waitFor(() => expect(decideOAuthConsent).toHaveBeenCalled());
      expect(vi.mocked(decideOAuthConsent).mock.calls[0][0]).toMatchObject({ organization_ids: [], portfolio_scope: true, allow_write: false });
    });
  });
});
