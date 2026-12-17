/** @vitest-environment jsdom */
// "Continuar conciliação" na lista de Contas (fincla-api#518): o rascunho vive no servidor, e a
// conta com conciliação em andamento oferece continuar — sem o id na URL nem no navegador.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import contract from "../../../api/__fixtures__/statement_import.example.json";
import { normalizeStatementImportListItem } from "../../../api/statementImports";
import { buildOverview, readyOverview } from "./accountsOverviewBuilder.js";

const listDraftsMock = vi.fn();
vi.mock("../../../api/statementImports", async (importOriginal) => ({
  ...(await importOriginal()),
  listStatementImportDrafts: (...args) => listDraftsMock(...args),
}));

const navigate = vi.fn();
vi.mock("@tanstack/react-router", async (importOriginal) => ({ ...(await importOriginal()), useRouter: () => ({ navigate }) }));

const overviewResult = readyOverview(buildOverview({ cash: [
  { id: contract.draft.account_id, name: "Itaú", balance: "1300.00" },
  { id: "outra", name: "Nubank", balance: "0.00" },
] }));
vi.mock("../../features/accounts/useAccountsData.js", () => ({
  useAccountsOverview: () => overviewResult,
  useAccountsData: () => ({
    isLoading: false, isSaving: false, error: "", hasLoaded: true,
    accounts: [{ id: contract.draft.account_id, name: "Itaú", type: "checking" }, { id: "outra", name: "Nubank", type: "checking" }],
    createAccount: vi.fn(), transfer: vi.fn(), reload: vi.fn(),
  }),
}));

import { AccountsPage } from "../AccountsPage.jsx";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

const drafts = () => contract.imports.imports.filter((i) => i.status === "draft").map(normalizeStatementImportListItem);

afterEach(() => {
  cleanup();
  listDraftsMock.mockReset();
});

describe("Contas: conciliação em andamento", () => {
  it("só a conta com rascunho oferece continuar, e continuar abre aquele rascunho sem abrir o detalhe", async () => {
    listDraftsMock.mockResolvedValue(drafts());
    const onContinue = vi.fn();
    const user = userEvent.setup();
    render(
      <AccountsPage organizationId="org" dataMode="live" onContinueReconciliation={onContinue} />,
    );

    const button = await screen.findByRole("button", { name: "Continuar conciliação" });
    expect(within(screen.getByRole("button", { name: /^Itaú, / })).getByRole("button", { name: "Continuar conciliação" })).toBe(button);
    expect(screen.getAllByRole("button", { name: "Continuar conciliação" })).toHaveLength(1);
    await user.click(button);

    expect(onContinue).toHaveBeenCalledWith(contract.draft.account_id, contract.draft.id);
    expect(navigate).not.toHaveBeenCalled();
    expect(listDraftsMock).toHaveBeenCalledWith("org");
  });

  it("quem não é dono (sem a ação) não busca nem vê rascunho", async () => {
    listDraftsMock.mockResolvedValue(drafts());
    render(<AccountsPage organizationId="org" dataMode="live" />);

    await screen.findByText("Itaú");
    expect(listDraftsMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Continuar conciliação" })).not.toBeInTheDocument();
  });

  it("se a busca falhar, a lista de contas segue igual", async () => {
    listDraftsMock.mockRejectedValue(new Error("rede"));
    render(<AccountsPage organizationId="org" dataMode="live" onContinueReconciliation={vi.fn()} />);

    await screen.findByText("Itaú");
    expect(screen.queryByRole("button", { name: "Continuar conciliação" })).not.toBeInTheDocument();
  });
});
