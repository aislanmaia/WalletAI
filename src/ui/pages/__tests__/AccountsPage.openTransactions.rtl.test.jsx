/** @vitest-environment jsdom */
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { buildOverview, readyOverview } from "./accountsOverviewBuilder.js";

const navigate = vi.fn();
vi.mock("@tanstack/react-router", async (importOriginal) => ({ ...(await importOriginal()), useRouter: () => ({ navigate }) }));

const overviewResult = readyOverview(buildOverview({ cash: [
  { id: "acc-a", name: "Conta A Itaú", balance: "1000.00" },
  { id: "acc-b", name: "Conta B Nubank", balance: "500.00" },
] }));
vi.mock("../../features/accounts/useAccountsData.js", () => ({
  useAccountsOverview: () => overviewResult,
  useAccountsData: () => ({
    isLoading: false, isSaving: false, error: "", hasLoaded: true,
    accounts: [{ id: "acc-a", account_id: "acc-a", name: "Conta A Itaú", type: "checking" }, { id: "acc-b", account_id: "acc-b", name: "Conta B Nubank", type: "checking" }],
    createAccount: vi.fn(), transfer: vi.fn(), reload: vi.fn(),
  }),
}));
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

import { AccountsPage } from "../AccountsPage.jsx";

afterEach(() => { cleanup(); navigate.mockReset(); });

describe("Minhas Contas → abrir a conta (B3)", () => {
  it("tocar numa conta abre o detalhe e não os lançamentos (a lista de lançamentos mora no detalhe)", async () => {
    render(<AccountsPage organizationId="org-1" dataMode="live" />);
    await userEvent.click(screen.getByRole("button", { name: /^Conta B Nubank, / }));
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith({ to: "/accounts/acc-b" });
  });
});
