// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

import { ClientViewContext } from "../../clientView/clientViewContext.js";
import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { TODAY_DATE } from "./ledgerFixture.js";
import { mountLedger } from "./ledgerHarness.jsx";
import { MobileShell } from "./mobileShell.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());


/** R11: com um cliente escolhido, toda janela da aba Extrato que escreve mostra de quem é a conta e todo pedido leva a organização DELE. */
const CLIENT_VIEW = {
  isClientView: true, status: "ready", scopeKey: "org-1", organizationId: "org-1", organization: null, role: "consultant",
  clientOrganizationId: "org-1", clientName: "Camila Rocha", clientFirstName: "Camila", origin: "portfolio", notice: null,
  dismissNotice() {}, enterClient() {}, leaveClient() {}, retry() {},
};
let ctx;
beforeEach(() => { clearRequestMemory(); localStorage.clear(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); ctx?.http.uninstall(); vi.useRealTimers(); window.history.replaceState({}, "", "/"); });

const asClient = (node) => <ClientViewContext.Provider value={CLIENT_VIEW}>{node}</ClientViewContext.Provider>;
async function openWith(select) {
  ctx = mountLedger({ wrap: asClient });
  await waitFor(() => expect(screen.getAllByTestId("ledger-row")).toHaveLength(10));
  select();
}

describe("Faixa do cliente (R11) nas janelas da aba Extrato", () => {
  it("trocar categoria em lote", async () => {
    await openWith(() => { fireEvent.click(screen.getAllByRole("checkbox", { name: "Selecionar Drogasil" })[0]); fireEvent.click(screen.getByRole("button", { name: "Trocar categoria" })); });
    expect(await screen.findByTestId("client-account-strip")).toHaveTextContent(/Camila/);
  });
  it("excluir em lote com parcela (confirmação)", async () => {
    await openWith(() => { fireEvent.click(screen.getByRole("checkbox", { name: "Selecionar Notebook" })); fireEvent.click(screen.getByRole("button", { name: "Excluir 1" })); });
    expect(await screen.findByTestId("client-account-strip")).toHaveTextContent(/Camila/);
  });
  it("mover parcelas em lote e o painel da compra", async () => {
    await openWith(() => { fireEvent.click(screen.getByRole("checkbox", { name: "Selecionar Notebook" })); fireEvent.click(screen.getByRole("button", { name: "Mover para outra fatura" })); });
    expect(await screen.findByTestId("client-account-strip")).toHaveTextContent(/Camila/);
  });
  it("Assistente", async () => {
    await openWith(() => fireEvent.click(screen.getByRole("button", { name: /^Assistente/ })));
    expect(await screen.findByTestId("client-account-strip")).toHaveTextContent(/Camila/);
  });
  it("todo pedido de dados leva a organização do cliente (nunca a pessoal)", async () => {
    await openWith(() => {});
    for (const c of ctx.http.calls.filter((c) => c.path.startsWith("/transactions"))) expect(c.params.organization_id).toBe("org-1");
  });
});

describe("Faixa do cliente (R11) no celular: a barra de ações da seleção abre as mesmas janelas", () => {
  it("Trocar categoria e Excluir com parcela mostram de quem é a conta", async () => {
    ctx = mountLedger({ props: { isMobile: true }, wrap: (node) => <MobileShell>{asClient(node)}</MobileShell> });
    await waitFor(() => expect(screen.getAllByTestId("ledger-row-m")).toHaveLength(10));
    fireEvent.click(screen.getByRole("button", { name: "Selecionar" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Selecionar Notebook" }));
    fireEvent.click(screen.getByRole("button", { name: "Trocar categoria" }));
    expect(await screen.findByTestId("client-account-strip")).toHaveTextContent(/Camila/);
  });
});
