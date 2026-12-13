// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const navigate = vi.fn();
let pathname = "/profile/organization";
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useRouterState: ({ select }) => select({ location: { pathname } }),
}));
vi.mock("../../features/settings/PushNotificationsSettings.jsx", () => ({ PushNotificationsSettings: () => null }));
vi.mock("../../features/passkeys/PasskeySettings.jsx", () => ({ PasskeySettings: () => null }));
vi.mock("../../features/subscription/BillingPanel.jsx", () => ({ BillingPanel: () => <div>billing</div> }));
vi.mock("../../features/organization/useOrganizationMembersData.js", () => ({
  useOrganizationMembersData: () => ({ members: [], invitations: [], loading: false, error: "", refresh: vi.fn(), data: null }),
}));
vi.mock("../../../api/whatsappConnections", () => ({
  listWhatsAppConnections: vi.fn().mockResolvedValue({ connections: [] }),
  linkWhatsAppPhone: vi.fn(),
  unlinkWhatsAppPhone: vi.fn(),
  getAssistantInfo: vi.fn().mockResolvedValue(null),
}));
vi.mock("../../../api/organizations", () => ({
  getOrganization: vi.fn(),
  updateOrganizationTimezone: vi.fn(),
  confirmOrganizationTimezone: vi.fn(),
}));
vi.mock("../../features/organization/baseCurrencyChange/BaseCurrencySetting.jsx", () => ({
  BaseCurrencySetting: ({ baseCurrency, onChanged }) => (
    <div data-testid="base-currency-row">
      <span>{`base:${baseCurrency}`}</span>
      <button type="button" onClick={() => onChanged({ organization: { id: "org-1", name: "Renomeada", timezone: "America/Sao_Paulo", today: "2026-12-12", base_currency: "EUR" } })}>apply-currency</button>
    </div>
  ),
}));

import { getOrganization } from "../../../api/organizations";
import { ActiveOrganizationProvider } from "../../time/ActiveOrganizationProvider.jsx";
import { ConfiguracoesPage } from "../ConfiguracoesPage.jsx";

const org = (over = {}) => ({ id: "org-1", name: "Finanças do Bruno", timezone: "America/Sao_Paulo", timezone_confirmed: true, today: "2026-12-12", base_currency: "BRL", org_type: "personal", ...over });
const deferred = () => { let resolve; let reject; const promise = new Promise((res, rej) => { resolve = res; reject = rej; }); return { promise, resolve, reject }; };
const user = { first_name: "Bruno", last_name: "R", email: "b@x.com", role: "owner", subscription: { plan: "pro" } };

const page = (organizationId = "org-1", props = {}) => (
  <ActiveOrganizationProvider organizationId={organizationId} user={user}>
    <ConfiguracoesPage onNav={() => {}} currentUser={user} dataMode="live" organizationId={organizationId} membershipRole="owner" {...props} />
  </ActiveOrganizationProvider>
);

beforeEach(() => {
  pathname = "/profile/organization";
  Element.prototype.scrollIntoView = vi.fn();
  getOrganization.mockReset();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-13T01:00:00Z"));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("ConfiguracoesPage > Organização reads the organization from the provider (F-H0)", () => {
  it("fetches the organization once (the provider), not a second time in the page", async () => {
    getOrganization.mockResolvedValue(org());
    render(page());
    expect(await screen.findByText("Finanças do Bruno")).toBeInTheDocument();
    expect(getOrganization).toHaveBeenCalledTimes(1);
  });

  it("puts the Fuso horário row between 'Moeda base' and 'ID da organização', and hands the base currency of the provider to its row", async () => {
    getOrganization.mockResolvedValue(org());
    render(page());
    await screen.findByText("Finanças do Bruno");
    const order = [...document.querySelectorAll('[data-testid="base-currency-row"], [data-spec="2.3.1"]')].map((el) => el.getAttribute("data-spec") ?? el.getAttribute("data-testid"));
    expect(order).toEqual(["base-currency-row", "2.3.1"]);
    const timezoneRow = document.querySelector('[data-spec="2.3.1"]');
    expect(timezoneRow.nextElementSibling).toHaveTextContent("ID da organização");
    expect(screen.getByText("base:BRL")).toBeInTheDocument();
    expect(timezoneRow).toHaveTextContent("Brasília · hoje é sáb, 12/12");
  });

  it("the owner gets the button; a member and a consultant do not", async () => {
    getOrganization.mockResolvedValue(org());
    const { unmount } = render(page());
    expect(await screen.findByRole("button", { name: "Trocar fuso horário da organização" })).toBeInTheDocument();
    unmount();
    for (const role of ["member", "consultant"]) {
      const view = render(page("org-1", { membershipRole: role }));
      await waitFor(() => expect(document.querySelector('[data-spec="2.3.1"]')).toHaveTextContent("Brasília"));
      expect(screen.queryByRole("button", { name: /Trocar fuso/ })).toBeNull();
      view.unmount();
    }
  });

  it("the organization error is visible with 'Tentar de novo', which re-reads", async () => {
    getOrganization.mockRejectedValueOnce(new Error("boom"));
    render(page());
    expect(await screen.findByText("Não foi possível carregar o fuso.")).toBeInTheDocument();
    getOrganization.mockResolvedValue(org());
    await userEvent.setup({ advanceTimers: () => {} }).click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Finanças do Bruno")).toBeInTheDocument();
    expect(screen.queryByText("Não foi possível carregar o fuso.")).toBeNull();
  });

  it("after a base-currency change the provider holds the answer (no reload)", async () => {
    getOrganization.mockResolvedValue(org());
    render(page());
    await screen.findByText("Finanças do Bruno");
    await userEvent.setup({ advanceTimers: () => {} }).click(screen.getByRole("button", { name: "apply-currency" }));
    expect(await screen.findByText("Renomeada")).toBeInTheDocument();
    expect(screen.getByText("base:EUR")).toBeInTheDocument();
    expect(getOrganization).toHaveBeenCalledTimes(1);
  });

  it("organization switch with a late answer: the name and zone of A never come back", async () => {
    const a = deferred();
    getOrganization.mockImplementation((id) => (id === "org-a" ? a.promise : Promise.resolve(org({ id: "org-b", name: "Casa B", timezone: "Asia/Tokyo", today: "2026-12-13" }))));
    const view = render(page("org-a"));
    view.rerender(page("org-b"));
    expect(await screen.findByText("Casa B")).toBeInTheDocument();
    await act(async () => { a.resolve(org({ id: "org-a", name: "Casa A", timezone: "America/Manaus" })); });
    expect(screen.queryByText("Casa A")).toBeNull();
    expect(within(document.querySelector('[data-spec="2.3.1"]')).queryByText(/Manaus/)).toBeNull();
  });
});

describe("ConfiguracoesPage > Conta: the Fuso horário row is real (it replaces the '(UTC-3) Brasília' placeholder)", () => {
  it("shows the user's zone and the Trocar button; the placeholder is gone", async () => {
    pathname = "/profile/account";
    getOrganization.mockResolvedValue(org());
    const me = { ...user, timezone: "Asia/Tokyo" };
    render(
      <ActiveOrganizationProvider organizationId="org-1" user={me}>
        <ConfiguracoesPage onNav={() => {}} currentUser={me} dataMode="live" organizationId="org-1" membershipRole="member" />
      </ActiveOrganizationProvider>,
    );
    const row = document.querySelector('[data-spec="2.4.1"]');
    expect(row).toHaveTextContent("Tóquio · dom, 13/12");
    expect(screen.queryByText("(UTC-3) Brasília")).toBeNull();
    expect(await screen.findByRole("button", { name: "Trocar seu fuso horário" })).toBeInTheDocument();
    // Any member (not only the owner) may change their own zone.
    expect(row).toHaveTextContent("O saldo segue o fuso da organização (Brasília).");
  });
});
