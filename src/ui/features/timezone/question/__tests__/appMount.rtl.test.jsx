// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O encaixe da pergunta única no `App` (dentro do `ActiveOrganizationProvider`): a dona num aparelho de Nova York, organização SP não confirmada.
const NAVIGATE = vi.hoisted(() => () => {});
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => NAVIGATE,
  useRouterState: ({ select }) => select({ location: { pathname: "/dashboard", searchStr: "", search: {} } }),
  Outlet: () => <div data-testid="outlet" />,
  useParams: () => ({}),
  useSearch: () => ({}),
}));
const ORG = vi.hoisted(() => ({ id: "org-1", name: "Casa", timezone: "America/Sao_Paulo", timezone_confirmed: false, today: "2026-12-13" }));
const SESSION = vi.hoisted(() => ({
  isAuthenticated: true, isBootstrapping: false, onboardingRequired: false, error: null, activeOrgId: "org-1",
  organizations: [{ organization: { id: "org-1", name: "Casa" }, membership: { role: "owner" } }],
  user: { id: "u1", first_name: "Maria", last_name: "Silva", email: "m@x.com", subscription: { is_entitled: true, status: "active", features: [] } },
  refreshAccess: () => {}, signIn: () => {}, signOut: () => {}, requestPasswordReset: () => {}, resetPasswordWithToken: () => {}, completeOnboarding: () => {},
}));
vi.mock("../../../../features/auth/useSession.js", () => ({ useSession: () => SESSION }));
vi.mock("../../../../features/onboarding/useFirstStepsLiveStatus.js", () => ({ useFirstStepsLiveStatus: () => ({ completedTx: false, completedBudget: false }) }));
vi.mock("../../../../routing/useAuthRedirects.js", () => ({ useAuthRedirects: () => {} }));
vi.mock("../../../../routing/useFinclaDocumentTitle.js", () => ({ useFinclaDocumentTitle: () => {} }));
vi.mock("../../../../money/useCurrencyRegistry.js", () => ({ ensureCurrencyRegistry: () => {} }));
vi.mock("../../../../features/novaTransacao/useTransactionModalController.js", () => ({
  useTransactionModalController: () => ({ txModalOpen: false, novaRecorrenciaModal: null, modalPreConfig: null, setModalPreConfig: vi.fn(), openTxModal: vi.fn(), closeTxModal: vi.fn() }),
}));
vi.mock("../../../../features/novaTransacao/NovaTransacaoModal.jsx", () => ({ NovaTransacaoModal: () => null }));
vi.mock("../../../../../api/organizations", async (orig) => ({ ...(await orig()), getOrganization: vi.fn(async () => ORG) }));
vi.mock("../../../../time/timezoneCatalog.js", async (orig) => ({ ...(await orig()), deviceTimezone: () => "America/New_York" }));

import App from "../../../../App.jsx";

const TITLE = "Parece que você está em Nova York";
beforeEach(() => { window.localStorage.clear(); SESSION.organizations[0].membership.role = "owner"; Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 1024 }); });
afterEach(() => { cleanup(); });

describe("<App> mounts the timezone question", () => {
  it("the owner on a New York device is asked", async () => {
    render(<App />);
    await act(async () => {});
    expect(await screen.findByRole("dialog", { name: TITLE })).toBeTruthy();
  });
  it("a member of the same organization is never asked", async () => {
    SESSION.organizations[0].membership.role = "member";
    render(<App />);
    await act(async () => {});
    expect(screen.queryByRole("dialog", { name: TITLE })).toBeNull();
  });
});
