/** @vitest-environment jsdom */

import React from "react";
import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { buildOverview, readyOverview } from "./accountsOverviewBuilder.js";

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

const overview = () => buildOverview({ cash: [
  { id: "a1", name: "Nubank", balance: "3750.00" },
  { id: "a2", name: "Reserva", balance: "5000.00", type: "savings" },
] });

describe("AccountsPage (B3)", () => {
  it("renderiza o saldo disponível, a grade de contas e as ações", () => {
    overviewResult = readyOverview(overview());
    const { container } = render(<AccountsPage organizationId="org-1" dataMode="live" />);
    const text = container.textContent || "";

    expect(screen.getByText("Saldo disponível")).toBeTruthy();
    expect(screen.getByText("+ Nova conta")).toBeTruthy();
    expect(screen.getByText("⇄ Transferir")).toBeTruthy();
    expect(text).toContain("8.750,00");
    expect(text).toContain("Nubank");
    expect(text).toContain("Reserva");
  });

  it("tocar numa conta abre o detalhe dela", async () => {
    overviewResult = readyOverview(overview());
    render(<AccountsPage organizationId="org-1" dataMode="live" />);
    await userEvent.click(screen.getByRole("button", { name: /^Nubank, / }));
    expect(navigate).toHaveBeenCalledWith({ to: "/accounts/a1" });
  });

  it("a ação de editar/ajustar/importar/desativar já não vive no cartão", () => {
    overviewResult = readyOverview(overview());
    render(<AccountsPage organizationId="org-1" dataMode="live" />);
    expect(screen.queryByLabelText("Ações da conta")).toBeNull();
  });
});

import { AccountsPage } from "../AccountsPage.jsx";
