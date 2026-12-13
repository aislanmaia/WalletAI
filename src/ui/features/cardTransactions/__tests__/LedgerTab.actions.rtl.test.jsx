// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { CardDetailFrame } from "../../cardDetail/CardDetailPage.jsx";
import { installHttp, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { ORG, PUB, TODAY_DATE, ledgerRoutes } from "./ledgerFixture.js";
import { mountLedger, text } from "./ledgerHarness.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let ctx;
beforeEach(() => { clearRequestMemory(); localStorage.clear(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); ctx?.http.uninstall(); vi.useRealTimers(); window.history.replaceState({}, "", "/"); });
const waitRows = (n = 10) => waitFor(() => expect(screen.getAllByTestId("ledger-row")).toHaveLength(n));
const row = (name) => screen.getAllByTestId("ledger-row").find((r) => text(r).includes(name));

describe("Linha: painel da compra, ✎ Editar e 🗑 Excluir (pelo CardActionsHost)", () => {
  it("clicar na linha abre o painel da compra e a linha aberta fica azul-clara", async () => {
    ctx = mountLedger();
    await waitRows();
    fireEvent.click(within(row("Notebook")).getByRole("button", { name: "Abrir Notebook" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    await waitFor(() => expect(row("Notebook").style.background).toBe("rgb(239, 246, 255)"));
  });

  it("'Editar {descrição}' abre o mesmo painel; 'Excluir {descrição}' de uma à vista em fatura aberta exclui direto com Desfazer", async () => {
    ctx = mountLedger();
    await waitRows();
    fireEvent.click(within(row("Notebook")).getByRole("button", { name: "Editar Notebook" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    cleanup(); ctx.http.uninstall();
    ctx = mountLedger();
    await waitRows();
    fireEvent.click(within(row("iFood")).getByRole("button", { name: "Excluir iFood" }));
    await waitFor(() => expect(ctx.deleted()).toEqual([901]));
    expect(await screen.findByText("Lançamento excluído")).toBeTruthy();
  });
});

describe("'Ver as N parcelas' (N34)", () => {
  it("do painel da compra, navega para o Extrato com a busca pela descrição (todas as faturas)", async () => {
    ctx = mountLedger();
    await waitRows();
    fireEvent.click(within(row("Notebook")).getByRole("button", { name: "Abrir Notebook" }));
    fireEvent.click(await screen.findByRole("button", { name: "Ver as 10 parcelas" }));
    expect(ctx.navigate).toHaveBeenCalledWith({ to: `/cards/${PUB}/transactions`, search: { fc_q: "Notebook" } });
  });

  it("a busca que chega pela URL com a aba já aberta preenche a caixa e refaz a lista sem a fatura", async () => {
    const calls = [];
    ctx = { http: installHttp(ledgerRoutes()) };
    function Stateful() {
      const [search, setSearch] = useState({});
      return <CardDetailFrame cardPublicId={PUB} tab="ledger" year={null} month={null} organizationId={ORG} search={search} onNewItem={vi.fn()} onNewCardRefund={vi.fn()}
        navigate={(target) => { calls.push(target); setSearch(target.search); }} />;
    }
    render(<Stateful />);
    await waitRows();
    fireEvent.click(within(row("Notebook")).getByRole("button", { name: "Abrir Notebook" }));
    fireEvent.click(await screen.findByRole("button", { name: "Ver as 10 parcelas" }));
    await waitFor(() => expect(screen.getByRole("searchbox", { name: "Buscar por descrição" }).value).toBe("Notebook"));
    await waitFor(() => expect(screen.getAllByTestId("ledger-row")).toHaveLength(1));
    const last = ctx.http.calls.filter((c) => c.path === "/transactions").at(-1).params;
    expect(last.description).toBe("Notebook");
    expect(last.invoice_id).toBeUndefined();
    expect(calls).toHaveLength(1);
  });
});

describe("'⋯' da aba (MN.02)", () => {
  it("registra Lançar compra · Selecionar lançamentos · Exportar lançamentos · Exibição (e não Assistente: no computador é o botão)", async () => {
    ctx = mountLedger();
    await waitRows();
    fireEvent.click(await screen.findByRole("button", { name: "Mais ações: Extrato" }));
    const menu = await screen.findByRole("menu");
    const items = within(menu).getAllByRole("menuitem").map(text);
    expect(items.slice(0, 4)).toEqual(["Lançar compra", "Selecionar lançamentos", "Exportar lançamentos", "Exibição"]);
    expect(items).not.toContain("Assistente");
  });

  it("'Exibição' abre a caixa; 'Selecionar lançamentos' põe o foco na 1ª caixa; 'Lançar compra' pede o lançamento deste cartão", async () => {
    const onNewItem = vi.fn();
    ctx = mountLedger({ props: { onNewItem } });
    await waitRows();
    const open = async (name) => { fireEvent.click(await screen.findByRole("button", { name: "Mais ações: Extrato" })); fireEvent.click(await screen.findByRole("menuitem", { name })); };
    await open("Selecionar lançamentos");
    await waitFor(() => expect(document.activeElement?.getAttribute("aria-label")).toBe("Selecionar Notebook"));
    await open("Lançar compra");
    expect(onNewItem).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111");
    await open("Exibição");
    expect(await screen.findByRole("menu", { name: "Exibição da lista" })).toBeTruthy();
  });
});

describe("Assistente (EX.04) e Exportar (EX.03, lote)", () => {
  it("o botão mostra o contador quando há alerta e abre o Assistente de produção", async () => {
    const assistant = { items: [{ kind: "duplicate", title: "Possível duplicata", detail: "Drogasil duas vezes", transaction_ids: [902, 903], suggestions: [] }], scanned: 10 };
    ctx = mountLedger({ routes: { extra: [{ match: /^\/transactions\/assistant$/, reply: () => ok(assistant) }] } });
    await waitRows();
    const button = await screen.findByRole("button", { name: "Assistente1" });
    fireEvent.click(button);
    expect(await screen.findByRole("dialog", { name: "Assistente" })).toBeTruthy();
    expect(await screen.findByText("Possível duplicata")).toBeTruthy();
  });

  it("Exportar abre o painel do recorte (com os filtros da tela) e o lote abre o da seleção, pelos ids", async () => {
    ctx = mountLedger();
    await waitRows();
    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    await waitFor(() => expect(ctx.http.calls.some((c) => c.path === "/transactions/summary" && c.params.invoice_id === 111 && c.params.locale === "pt-BR")).toBe(true));
    fireEvent.keyDown(document, { key: "Escape" });
    cleanup(); ctx.http.uninstall();
    ctx = mountLedger();
    await waitRows();
    for (const b of screen.getAllByRole("checkbox", { name: "Selecionar Drogasil" }).slice(0, 2)) fireEvent.click(b);
    fireEvent.click(within(screen.getByRole("toolbar", { name: "Ações em lote" })).getByRole("button", { name: "Exportar" }));
    await waitFor(() => expect(ctx.http.calls.some((c) => c.path === "/transactions/summary" && JSON.stringify(c.params.ids) === JSON.stringify([902, 903]))).toBe(true));
  });
});
