/** @vitest-environment jsdom */

import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import axios from "axios";
import apiClient from "../../../api/client";
import { clearRequestMemory } from "../../features/cards/model/hooks/requestKey.js";
import { DEMO_ORGANIZATION_ID, resetDemoCardsApi } from "../../features/cards/demo/demoCardsApi.js";
import { CardHomePage } from "../../features/cardHome/CardHomePage.jsx";
import { CardDetailFrame } from "../../features/cardDetail/CardDetailPage.jsx";
import { cardTabFromPathname } from "../../routing/cardNav.js";
import { CardsEntryPage } from "../CardsEntryPage.jsx";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

const PRINCIPAL = "d1a50000-0000-4000-8000-000000000001";
let initialAdapter;
beforeEach(() => {
  clearRequestMemory();
  resetDemoCardsApi();
  initialAdapter = apiClient.defaults.adapter;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0)); // 03/12/2026
});
afterEach(() => { cleanup(); vi.useRealTimers(); apiClient.defaults.adapter = initialAdapter; });

const home = (props) => render(<CardsEntryPage {...props}>{(scope) => <CardHomePage {...scope} navigate={() => {}} />}</CardsEntryPage>);

function Frame({ scope }) {
  const [tab, setTab] = useState("invoices");
  const navigate = ({ to }) => { const next = cardTabFromPathname(to); if (next) setTab(next); };
  return <CardDetailFrame {...scope} cardPublicId={PRINCIPAL} tab={tab} year={2026} month={12} navigate={navigate} isMobile={false} onNewItem={vi.fn()} onNewCardRefund={vi.fn()} onReconcileInvoice={vi.fn()} />;
}

describe("CardsEntryPage (N44): demonstração e vazio", () => {
  it("com organização real o Hub recebe a organização e a API NÃO é trocada", () => {
    let seen;
    render(<CardsEntryPage dataMode="live" organizationId="org-real">{(scope) => { seen = scope; return <div>Hub</div>; }}</CardsEntryPage>);
    expect(screen.getByText("Hub")).toBeInTheDocument();
    expect(seen.organizationId).toBe("org-real");
    expect(apiClient.defaults.adapter).toBe(initialAdapter);
  });

  it("no vazio (live sem organização) um pedido de sessão/outra organização ainda chega ao adaptador real", async () => {
    const spy = vi.spyOn(axios, "getAdapter").mockImplementation(() => async (config) => ({ status: 200, statusText: "", data: { me: true }, headers: {}, config }));
    let answer;
    render(<CardsEntryPage dataMode="live" organizationId={null}>{() => <button onClick={async () => { answer = (await apiClient.get("/auth/me")).data; }}>ping</button>}</CardsEntryPage>);
    fireEvent.click(await screen.findByText("ping"));
    await waitFor(() => expect(answer).toEqual({ me: true }));
    spy.mockRestore();
  });

  it("mock sem organização: a tela inicial nova com os cartões de exemplo, na ordem da carteira", async () => {
    home({ dataMode: "mock", organizationId: null });
    // O esqueleto também diz "A pagar até": só o nome do cartão prova que os dados chegaram.
    const namesNow = () => screen.queryAllByText(/^(Principal|Viagens)$/).map((n) => n.textContent);
    await waitFor(() => expect(namesNow()).toContain("Viagens"), { timeout: 6000 });
    const names = namesNow();
    expect(screen.getByText(/A pagar até 18\/12/)).toBeInTheDocument();
    expect(names[0]).toBe("Principal");
    expect(names).toContain("Viagens");
    expect(screen.queryByText("Você ainda não tem cartões")).toBeNull();
  });

  it.each([["empty", null], ["live", null], ["empty", "org-1"]])("modo %s com organização %s: o vazio, sem cartão inventado", async (dataMode, organizationId) => {
    home({ dataMode, organizationId });
    expect(await screen.findByText("Você ainda não tem cartões")).toBeInTheDocument();
    expect(screen.queryByText("Principal")).toBeNull();
  });

  it("trocar o cenário com a tela aberta recarrega: do vazio para 'Com dados' mostra a demonstração sem sair da tela", async () => {
    const view = home({ dataMode: "empty", organizationId: null });
    expect(await screen.findByText("Você ainda não tem cartões")).toBeInTheDocument();
    view.rerender(<CardsEntryPage dataMode="mock" organizationId={null}>{(scope) => <CardHomePage {...scope} navigate={() => {}} />}</CardsEntryPage>);
    await screen.findAllByText("Viagens", {}, { timeout: 6000 });
    expect(screen.getByText(/A pagar até 18\/12/)).toBeInTheDocument();
    expect(screen.queryByText("Você ainda não tem cartões")).toBeNull();
    // E de volta ao vazio: nada da demonstração fica na tela.
    view.rerender(<CardsEntryPage dataMode="empty" organizationId={null}>{(scope) => <CardHomePage {...scope} navigate={() => {}} />}</CardsEntryPage>);
    expect(await screen.findByText("Você ainda não tem cartões")).toBeInTheDocument();
    expect(screen.queryByText("Viagens")).toBeNull();
  });

  it("a janela de novo cartão abre na demonstração", async () => {
    home({ dataMode: "mock", organizationId: null });
    await screen.findAllByText("Viagens", {}, { timeout: 6000 });
    fireEvent.click(screen.getAllByRole("button", { name: /Adicionar cartão/ })[0]);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("dentro do cartão: as três abas trocam e mostram as compras de exemplo (valor e ordem)", async () => {
    render(<CardsEntryPage dataMode="mock" organizationId={null}>{(scope) => <Frame scope={scope} />}</CardsEntryPage>);
    const panel = await screen.findByTestId("invoice-panel");
    expect(panel.textContent).toContain("Fatura de dezembro");
    fireEvent.click(screen.getByRole("tab", { name: "Extrato" }));
    const row = await screen.findByText("Notebook");
    expect(row).toBeInTheDocument();
    const text = document.body.textContent;
    expect(text).toMatch(/Notebook.{0,3}3\/10/);
    expect(text).toMatch(/Compras pessoais.*R\$\s*489,90/);
    // Ordem: data da compra, da mais nova para a mais antiga (Hotel 02/11 → Notebook 26/08 → Geladeira 29/06).
    expect(text.indexOf("Hotel em Gramado")).toBeLessThan(text.indexOf("Notebook"));
    expect(text.indexOf("Notebook")).toBeLessThan(text.indexOf("Geladeira"));
    fireEvent.click(screen.getByRole("tab", { name: "Compromissos" }));
    await waitFor(() => expect(screen.getByRole("tab", { name: "Compromissos" }).getAttribute("aria-selected")).toBe("true"));
    await waitFor(() => expect(within(document.body).getAllByText(/Notebook|Geladeira|Hotel/).length).toBeGreaterThan(0));
  });
});
