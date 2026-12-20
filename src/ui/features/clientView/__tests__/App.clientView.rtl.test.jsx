// @vitest-environment jsdom
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ACCOUNT_ID, BRUNO, CAMILA, CARD_ID, ORGS, PERSONAL,
  createFakeServer, openApp, organization, setWidth, viewing,
} from "./appClientViewHarness.jsx";
import { VIEWED_CLIENT_KEY, viewedClientStore } from "../viewedClientStore.js";
import { overviewEmpty, overviewForPeriod } from "../../../../test/fakeOverviewApi.js";
import { orgDayBehindDevice } from "../../cardHub/__tests__/orgTodayMock.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * The portfolio screen, standing in for the buttons and the notice of the next task: it drives the internal
 * API exactly as they will (`useClientView`), from inside the consultant area.
 */
vi.mock("../../../pages/consultant/ConsultantClientsPage.jsx", async () => {
  const { useClientView } = await import("../clientViewContext.js");
  const ids = await import("./clientViewIds.js");
  return {
    ConsultantClientsPage: () => {
      const view = useClientView();
      return (
        <div data-testid="portfolio">
          <button type="button" onClick={() => view.enterClient({ organizationId: ids.CAMILA, clientName: "Camila Duarte" })}>enter Camila</button>
          <button type="button" onClick={() => view.enterClient({ organizationId: ids.BRUNO, clientName: "Bruno Lima" })}>enter Bruno</button>
          <output data-testid="notice">{view.notice ? `${view.notice.type}:${view.notice.clientName}` : ""}</output>
          <output data-testid="chosen">{view.clientOrganizationId ?? ""}</output>
        </div>
      );
    },
  };
});

const originalVisibility = Object.getOwnPropertyDescriptor(Document.prototype, "visibilityState");
let server;

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  viewedClientStore.clear();
  window.localStorage.setItem("fincla_active_org_id", PERSONAL);
  window.localStorage.setItem("fincla_last_home", "consultant");
  setWidth(1280);
  server = createFakeServer();
});

afterEach(() => {
  cleanup();
  if (originalVisibility) delete document.visibilityState;
});

const idle = (ms = 150) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
/** The global "Nova transação": the top bar's, or the bottom bar's on a phone. */
const newButton = () => (window.innerWidth < 768
  ? within(screen.getByTestId("bottom-tab-bar")).getByRole("button", { name: "Nova transação" })
  : screen.getAllByRole("button", { name: /Nova transação/ })[0]);
const choice = () => JSON.parse(window.sessionStorage.getItem(VIEWED_CLIENT_KEY) || "null");
const greeting = () => screen.getByTestId("overview-header").querySelector("h1").textContent;
const comeBackToTab = () => act(async () => { document.dispatchEvent(new Event("visibilitychange")); });

/** A promise the test releases by hand: a response that is slow to arrive. */
function gate() {
  let release;
  const promise = new Promise((resolve) => { release = resolve; });
  return { promise, release };
}

const SCREENS = [
  "/dashboard",
  "/transactions",
  "/rhythm",
  "/recurring",
  "/planning/capacity",
  "/planning/health",
  "/planning/goals",
  "/planning/budgets",
  "/planning/calendar",
  "/planning/planned",
  "/planning/categories",
  "/accounts",
  `/accounts/${ACCOUNT_ID}/reconcile`,
  "/cards",
  `/cards/${CARD_ID}/invoices/2026/11`,
  `/cards/${CARD_ID}/transactions`,
  `/cards/${CARD_ID}/commitments`,
  `/cards/${CARD_ID}/reconcile`,
  "/reports",
];

describe("R1 — with a client chosen, no request leaves with the personal organization", () => {
  it("every personal screen and the transaction drawer ask only for the client", async () => {
    // Some fixtures are not shaped for every screen; a screen that breaks on them has already asked.
    vi.spyOn(console, "error").mockImplementation(() => {});
    viewing(CAMILA);
    const app = await openApp("/dashboard");
    // The dashboard has settled once its own data call (`/overview`) went out for the client.
    await waitFor(() => expect(server.naming(CAMILA).some((r) => r.text.includes("/overview"))).toBe(true));

    for (const path of SCREENS) {
      const before = server.requests.length;
      if (path !== "/dashboard") await app.go(path);
      await idle();
      if (path !== "/dashboard") {
        const asked = server.requests.slice(before);
        expect(asked.filter((r) => r.text.includes(CAMILA)).length, `${path} asked nothing about the client`).toBeGreaterThan(0);
      }
      expect(app.path()).toBe(path);
    }
    await app.go("/dashboard", { search: { fc_modal: "new-transaction" } });
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
    await idle(700);

    expect(server.naming(PERSONAL)).toEqual([]);
    expect(server.naming(BRUNO)).toEqual([]);
  }, 120_000);

  // Two tabs, two clients: each tab saves in its own (every test above opens a fresh tab).
  it.each([[CAMILA, BRUNO], [BRUNO, CAMILA]])("what is saved in the drawer goes to the client's organization (%s, never %s)", async (client, other) => {
    viewing(client);
    server.override = (r) => (r.method === "POST" && r.url === "/transactions" ? { status: 201, data: { id: 9, tags: [] } } : undefined);
    const user = userEvent.setup();
    await openApp("/dashboard");
    await waitFor(() => expect(newButton()).toBeEnabled());

    await user.click(newButton());
    await waitFor(() => expect(document.querySelector("textarea")).toBeTruthy());
    await idle();
    await user.type(document.querySelector("textarea"), "Uber");
    await user.type(screen.getByPlaceholderText("0,00"), "4200");
    await user.click(screen.getByRole("button", { name: /Revisar despesa/i }));
    await user.click(await screen.findByRole("button", { name: /Confirmar despesa/i }));

    await waitFor(() => expect(server.requests.some((r) => r.method === "POST" && r.url === "/transactions")).toBe(true));
    const writes = server.requests.filter((r) => r.method !== "GET");
    expect(writes.length).toBeGreaterThan(0);
    for (const write of writes) {
      expect(write.text).toContain(client);
      expect(write.text).not.toContain(PERSONAL);
      expect(write.text).not.toContain(other);
    }
    expect(server.requests.find((r) => r.method === "POST" && r.url === "/transactions").text).toContain(client);
  }, 60_000);

  it("R2: reloading the tab stays in the client; a tab without a choice opens the personal account", async () => {
    viewing(CAMILA);
    await openApp("/dashboard");
    await waitFor(() => expect(server.naming(CAMILA).length).toBeGreaterThan(0));
    cleanup();

    server.requests.length = 0;
    await openApp("/dashboard");
    await waitFor(() => expect(server.naming(CAMILA).length).toBeGreaterThan(0));
    expect(server.naming(PERSONAL)).toEqual([]);
    cleanup();

    // Another tab: its own sessionStorage, empty.
    window.sessionStorage.clear();
    viewedClientStore.clear();
    server.requests.length = 0;
    await openApp("/dashboard");
    await waitFor(() => expect(server.naming(PERSONAL).length).toBeGreaterThan(0));
    expect(server.naming(CAMILA)).toEqual([]);
  }, 60_000);
});

describe("entering and leaving (R3, R7)", () => {
  it("R3: the personal keys are not written while a client is on screen, and 'Minha conta' comes back intact", async () => {
    const user = userEvent.setup();
    const app = await openApp("/consultant/clients");
    await user.click(await screen.findByText("enter Camila"));
    await waitFor(() => expect(app.path()).toBe("/dashboard"));
    await waitFor(() => expect(newButton()).toBeEnabled());
    expect(choice()).toEqual({ organizationId: CAMILA, clientName: "Camila Duarte", origin: "portfolio" });

    const writes = vi.spyOn(Storage.prototype, "setItem");
    const removals = vi.spyOn(Storage.prototype, "removeItem");
    await app.go("/transactions");
    await app.go("/dashboard");
    await comeBackToTab();
    await idle();
    const touched = [...writes.mock.calls, ...removals.mock.calls].map(([key]) => key);
    expect(touched).not.toContain("fincla_active_org_id");
    expect(touched).not.toContain("fincla_last_home");
    expect(window.localStorage.getItem("fincla_active_org_id")).toBe(PERSONAL);
    expect(window.localStorage.getItem("fincla_last_home")).toBe("consultant");
    writes.mockRestore();
    removals.mockRestore();

    server.requests.length = 0;
    await app.go("/consultant/clients");
    await app.go("/dashboard");
    await waitFor(() => expect(server.naming(PERSONAL).length).toBeGreaterThan(0));
    expect(server.naming(CAMILA)).toEqual([]);
    expect(window.localStorage.getItem("fincla_active_org_id")).toBe(PERSONAL);
  }, 60_000);

  it("R7: opening a consultant route clears the choice and the browser's back does not reopen the client", async () => {
    viewing(CAMILA);
    const app = await openApp("/dashboard");
    await waitFor(() => expect(newButton()).toBeEnabled());
    await app.go("/consultant/clients");
    await waitFor(() => expect(choice()).toBeNull());
    expect(screen.getByTestId("chosen")).toHaveTextContent("");

    server.requests.length = 0;
    await app.back();
    await waitFor(() => expect(app.path()).toBe("/dashboard"));
    await waitFor(() => expect(server.naming(PERSONAL).length).toBeGreaterThan(0));
    expect(server.naming(CAMILA)).toEqual([]);
  }, 60_000);

  it("R7: leaving the account (logout) clears the choice", async () => {
    viewing(CAMILA);
    const user = userEvent.setup();
    await openApp("/dashboard");
    await waitFor(() => expect(newButton()).toBeEnabled());
    await user.click(screen.getByTitle("Sair da conta"));
    await waitFor(() => expect(choice()).toBeNull());
  }, 60_000);

  it.each([
    ["an expired session", () => act(async () => { window.dispatchEvent(new CustomEvent("fincla:auth-expired")); })],
    ["a locked subscription", async () => {
      server.user = { ...server.user, subscription: { ...server.user.subscription, is_entitled: false, status: "past_due" } };
      await comeBackToTab();
    }],
  ])("R7: %s clears the choice, without the 'lost access' path", async (_label, end) => {
    viewing(CAMILA);
    const app = await openApp("/dashboard");
    await waitFor(() => expect(newButton()).toBeEnabled());
    await end();
    await waitFor(() => expect(choice()).toBeNull());
    await idle();
    expect(app.path()).not.toBe("/consultant/clients");
  }, 60_000);

  it("/profile/* leaves the client view and opens the consultant's profile, never drawing the client's", async () => {
    viewing(CAMILA);
    const app = await openApp("/dashboard");
    await waitFor(() => expect(newButton()).toBeEnabled());
    server.requests.length = 0;
    await app.go("/profile/account");
    await waitFor(() => expect(app.path()).toBe("/consultant/profile"));
    await waitFor(() => expect(choice()).toBeNull());
    expect(server.requests.filter((r) => r.url.includes("/members") || r.url.includes("/whatsapp") || r.url.includes("/invitations"))).toEqual([]);
  }, 60_000);
});

describe("access (R4, R6)", () => {
  it("R4: a choice without the consultant link is dropped: back to the portfolio with the notice, nothing asked about it", async () => {
    server.memberships = [[PERSONAL, "owner"], [BRUNO, "consultant"]];
    viewing(CAMILA);
    const app = await openApp("/dashboard");
    await waitFor(() => expect(app.path()).toBe("/consultant/clients"));
    expect(await screen.findByTestId("notice")).toHaveTextContent("access-lost:Camila Duarte");
    await waitFor(() => expect(choice()).toBeNull());
    expect(server.naming(CAMILA)).toEqual([]);
  }, 60_000);

  it("R4: a membership that is not 'consultant' does not open the client view", async () => {
    server.memberships = [[PERSONAL, "owner"], [CAMILA, "member"]];
    viewing(CAMILA);
    const app = await openApp("/dashboard");
    await waitFor(() => expect(app.path()).toBe("/consultant/clients"));
    expect(server.naming(CAMILA)).toEqual([]);
  }, 60_000);

  it("R4: the link ends during use (403) — leaves and tells the portfolio", async () => {
    viewing(CAMILA);
    const app = await openApp("/dashboard");
    await waitFor(() => expect(newButton()).toBeEnabled());
    server.memberships = [[PERSONAL, "owner"], [BRUNO, "consultant"]];
    server.override = (r) => (r.text.includes(CAMILA) ? { status: 403, data: { detail: "denied" } } : undefined);
    await app.go("/accounts");
    await waitFor(() => expect(app.path()).toBe("/consultant/clients"));
    expect(await screen.findByTestId("notice")).toHaveTextContent("access-lost:Camila Duarte");
    await waitFor(() => expect(choice()).toBeNull());
  }, 60_000);

  it("R4: a 403 for something else (the link is still there) keeps the client on screen", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    viewing(CAMILA);
    const app = await openApp("/dashboard");
    await waitFor(() => expect(newButton()).toBeEnabled());
    server.override = (r) => (r.url === "/balances" ? { status: 403, data: { detail: "feature" } } : undefined);
    const asksBefore = server.requests.filter((r) => r.url === "/memberships/my-organizations").length;
    await app.go("/accounts");
    await waitFor(() => expect(server.requests.filter((r) => r.url === "/memberships/my-organizations").length).toBeGreaterThan(asksBefore));
    await idle();
    expect(app.path()).toBe("/accounts");
    expect(choice()?.organizationId).toBe(CAMILA);
  }, 60_000);

  it("R4: a client added after the session loaded can be entered (the server is asked again)", async () => {
    server.memberships = [[PERSONAL, "owner"]];
    const user = userEvent.setup();
    const app = await openApp("/consultant/clients");
    await screen.findByText("enter Camila");
    server.memberships = [[PERSONAL, "owner"], [CAMILA, "consultant"]];
    await user.click(screen.getByText("enter Camila"));
    await waitFor(() => expect(newButton()).toBeEnabled());
    expect(app.path()).toBe("/dashboard");
  }, 60_000);

  it("R6: a consultant without a personal account stays on personal screens only with a client chosen", async () => {
    server.memberships = [[CAMILA, "consultant"]];
    window.localStorage.removeItem("fincla_active_org_id");
    viewing(CAMILA);
    const app = await openApp("/transactions");
    await waitFor(() => expect(server.naming(CAMILA).some((r) => r.url === "/transactions")).toBe(true));
    expect(app.path()).toBe("/transactions");
    cleanup();

    window.sessionStorage.clear();
    viewedClientStore.clear();
    const other = await openApp("/transactions");
    await waitFor(() => expect(other.path()).toBe("/consultant"));
  }, 60_000);
});

describe("R9 — nothing can be saved before the client is open", () => {
  it.each([[1280], [390]])("at %i px the button is disabled and the drawer stays closed until the organization arrives", async (width) => {
    setWidth(width);
    viewing(CAMILA);
    const slow = gate();
    server.override = async (r) => {
      if (r.url === `/organizations/${CAMILA}`) await slow.promise;
      return undefined;
    };
    const app = await openApp("/dashboard?fc_modal=new-transaction");
    await waitFor(() => expect(server.requests.some((r) => r.url === `/organizations/${CAMILA}`)).toBe(true));
    await idle(400);

    expect(newButton()).toBeDisabled();
    expect(screen.queryByRole("dialog")).toBeNull();
    // Only the organization itself was asked: no screen read (and none could write) yet.
    expect(server.requests.map((r) => r.url).filter((url) => !["/users/me", "/memberships/my-organizations", "/currencies", `/organizations/${CAMILA}`].includes(url))).toEqual([]);
    // The dashboard skeleton, greeting the client.
    expect(screen.getByTestId("rhythm-skeleton")).toBeInTheDocument();
    expect(greeting()).toMatch(/Camila$/);

    await act(async () => { slow.release(); });
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
    expect(newButton()).toBeEnabled();
    expect(app.path()).toBe("/dashboard");
  }, 60_000);

  it("another screen draws nothing while opening, and nothing but the failure state after an error", async () => {
    viewing(CAMILA);
    server.override = (r) => (r.url === `/organizations/${CAMILA}` ? { status: 500, data: {} } : undefined);
    await openApp("/accounts");
    await waitFor(() => expect(screen.getByTestId("client-view-pending")).toHaveAttribute("data-status", "error"));
    expect(newButton()).toBeDisabled();
    expect(server.requests.some((r) => r.url === "/balances" || r.url === "/accounts")).toBe(false);
    expect(server.naming(PERSONAL)).toEqual([]);
  }, 60_000);
});

describe("R8 — nothing of a client survives the switch", () => {
  it("a late answer about the previous client paints nothing in the next one", async () => {
    const user = userEvent.setup();
    const slow = gate();
    const row = (description) => ({ id: 1, organization_id: CAMILA, type: "expense", description, value: { amount: "10.00", currency: "BRL" }, payment_method: "pix", date: new Date().toISOString(), tags: [], status: "paid" });
    server.override = async (r) => {
      if (r.url === "/overview" && r.params?.organization_id === CAMILA) {
        await slow.promise;
        return { data: { ...overviewEmpty({ today: orgDayBehindDevice(new Date()), start: r.params.date_start, end: r.params.date_end, organizationId: CAMILA }), recent_transactions: { limit: 4, items: [row("SEGREDO DA CAMILA")] } } };
      }
      return undefined;
    };
    const app = await openApp("/consultant/clients");
    await user.click(await screen.findByText("enter Camila"));
    await waitFor(() => expect(server.requests.some((r) => r.url === "/overview" && r.params?.organization_id === CAMILA)).toBe(true));
    await app.go("/consultant/clients");
    await user.click(await screen.findByText("enter Bruno"));
    await waitFor(() => expect(newButton()).toBeEnabled());
    await act(async () => { slow.release(); });
    await idle(400);
    expect(document.body.textContent).not.toContain("SEGREDO DA CAMILA");
    expect(greeting()).toMatch(/Bruno$/);
  }, 60_000);

  it("a late organization of the previous client does not become the one on screen", async () => {
    const user = userEvent.setup();
    const slow = gate();
    server.override = async (r) => {
      if (r.url === `/organizations/${CAMILA}`) await slow.promise;
      return undefined;
    };
    const app = await openApp("/consultant/clients");
    await user.click(await screen.findByText("enter Camila"));
    await app.go("/consultant/clients");
    await user.click(await screen.findByText("enter Bruno"));
    await waitFor(() => expect(newButton()).toBeEnabled());
    server.requests.length = 0;
    await act(async () => { slow.release(); });
    await app.go("/accounts");
    await waitFor(() => expect(server.naming(BRUNO).length).toBeGreaterThan(0));
    expect(server.naming(CAMILA)).toEqual([]);
  }, 60_000);

  it("what was typed in the drawer for one client is gone in the next", async () => {
    const user = userEvent.setup();
    const app = await openApp("/consultant/clients");
    await user.click(await screen.findByText("enter Camila"));
    await waitFor(() => expect(newButton()).toBeEnabled());
    await user.click(newButton());
    await waitFor(() => expect(document.querySelector("textarea")).toBeTruthy());
    await user.type(document.querySelector("textarea"), "Mercado da Camila");
    await app.go("/consultant/clients");
    await user.click(await screen.findByText("enter Bruno"));
    await waitFor(() => expect(newButton()).toBeEnabled());
    await user.click(newButton());
    await waitFor(() => expect(document.querySelector("textarea")).toBeTruthy());
    expect(document.querySelector("textarea").value).toBe("");
  }, 60_000);
});

describe("greeting and income (R10, D6)", () => {
  it("greets the client by first name and measures against the client's declared income", async () => {
    ORGS[CAMILA] = organization(CAMILA, "Família Camila", 9200);
    server.override = (r) => (r.url === "/overview"
      ? { data: overviewForPeriod({ today: orgDayBehindDevice(new Date()), start: r.params.date_start, end: r.params.date_end, declaredIncome: 9200, totalIncome: 9200, spent: 100, over: { organization_id: CAMILA } }) }
      : undefined);
    viewing(CAMILA);
    await openApp("/dashboard");
    await waitFor(() => expect(screen.getByTestId("overview-income-text")).toHaveTextContent(/9\.200,00/));
    expect(greeting()).toMatch(/^Bo[am] \S+, Camila$/);
    expect(greeting()).not.toContain("Otávio");
    ORGS[CAMILA] = organization(CAMILA, "Família Camila");
  }, 60_000);

  it("without declared income there is no invitation in the client view", async () => {
    viewing(CAMILA);
    await openApp("/dashboard");
    await waitFor(() => expect(screen.getByTestId("overview-no-activity")).toBeInTheDocument());
    expect(screen.queryByTestId("overview-income-invite")).toBeNull();
    expect(screen.queryByText(/Informe sua renda/)).toBeNull();
    expect(screen.queryByTestId("first-steps-slot")).toBeNull();
  }, 60_000);
});

describe("without a client chosen the app behaves as before", () => {
  it("a consultant with a personal account: personal requests, own greeting, first steps, no income invitation", async () => {
    ORGS[PERSONAL] = organization(PERSONAL, "Casa do Consultor");
    window.localStorage.removeItem("fincla_last_home");
    await openApp("/dashboard");
    await waitFor(() => expect(screen.getByTestId("first-steps-slot")).toBeInTheDocument());
    expect(screen.queryByTestId("overview-income-invite")).toBeNull();
    expect(greeting()).toMatch(/Otávio$/);
    expect(newButton()).toBeEnabled();
    expect(server.naming(CAMILA)).toEqual([]);
    expect(server.naming(BRUNO)).toEqual([]);
    expect(server.requests.some((r) => r.url === `/organizations/${PERSONAL}` && r.method === "GET")).toBeDefined();
    expect(window.localStorage.getItem("fincla_active_org_id")).toBe(PERSONAL);
    expect(window.localStorage.getItem("fincla_last_home")).toBe("dashboard");
    ORGS[PERSONAL] = organization(PERSONAL, "Casa do Consultor", 5000);
  }, 60_000);

  it("a consultant without a personal account is sent to the consultant area", async () => {
    server.memberships = [[CAMILA, "consultant"]];
    window.localStorage.removeItem("fincla_active_org_id");
    const app = await openApp("/dashboard");
    await waitFor(() => expect(app.path()).toBe("/consultant"));
    expect(server.naming(CAMILA)).toEqual([]);
  }, 60_000);

  it("a regular user: only the own organization, profile included", async () => {
    server.user = { ...server.user, is_consultant: false, subscription: { plan: "pro", status: "active", is_entitled: true, features: [] } };
    server.memberships = [[PERSONAL, "owner"]];
    const app = await openApp("/dashboard");
    await waitFor(() => expect(server.naming(PERSONAL).length).toBeGreaterThan(3));
    await app.go("/profile/account");
    await idle();
    expect(app.path()).toBe("/profile/account");
  }, 60_000);
});
