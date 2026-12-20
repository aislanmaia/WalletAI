/** @vitest-environment jsdom */

// D3 (QA): no celular com o shell, a barra de cima só aparece ao rolar (tela "main"), então o título e o ⋯ têm de estar
// na PRÓPRIA tela, parados, sem rolar (SPEC MC-M1).
import React from "react";
import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { buildOverview, readyOverview } from "./accountsOverviewBuilder.js";
import { MobileChromeContext } from "../../layouts/mobileChrome.js";
import { AccountsPage } from "../AccountsPage.jsx";

const navigate = vi.fn();
vi.mock("@tanstack/react-router", async (importOriginal) => ({ ...(await importOriginal()), useRouter: () => ({ navigate }) }));

let overviewResult;
vi.mock("../../features/accounts/useAccountsData.js", () => ({
  useAccountsOverview: () => overviewResult,
  useAccountsData: () => ({
    isLoading: false, isSaving: false, error: "", hasLoaded: true, accounts: [
      { id: "a1", account_id: "a1", name: "Nubank", type: "checking" },
      { id: "a2", account_id: "a2", name: "Reserva", type: "savings" },
    ],
    createAccount: vi.fn(), transfer: vi.fn(), reload: vi.fn(),
  }),
}));
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

afterEach(() => { cleanup(); navigate.mockReset(); });

const chrome = { setSelection: () => {}, setMenu: () => {}, setTop: () => {}, setScroller: () => {} };
const mobile = () => render(
  <MobileChromeContext.Provider value={chrome}>
    <AccountsPage organizationId="org-1" dataMode="live" isMobile />
  </MobileChromeContext.Provider>,
);

describe("AccountsPage no celular com o shell (MC-M1)", () => {
  it("mostra o título e o ⋯ parados, sem esperar a rolagem", () => {
    overviewResult = readyOverview(buildOverview({ cash: [
      { id: "a1", name: "Nubank", balance: "3750.00" },
      { id: "a2", name: "Reserva", balance: "5000.00", type: "savings" },
    ] }));
    mobile();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Minhas Contas");
    expect(screen.getByRole("button", { name: /Mais ações: nova conta, transferir/i })).toBeTruthy();
  });

  it("o ⋯ abre “Nova conta” e “Transferir”", async () => {
    overviewResult = readyOverview(buildOverview({ cash: [
      { id: "a1", name: "Nubank", balance: "3750.00" },
      { id: "a2", name: "Reserva", balance: "5000.00", type: "savings" },
    ] }));
    mobile();
    await userEvent.click(screen.getByRole("button", { name: /Mais ações: nova conta, transferir/i }));
    const menu = screen.getByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Nova conta" })).toBeTruthy();
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Transferir" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});
