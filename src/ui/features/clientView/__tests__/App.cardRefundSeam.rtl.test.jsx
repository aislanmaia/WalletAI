// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createFakeServer, openApp, setWidth } from "./appClientViewHarness.jsx";
import { viewedClientStore } from "../viewedClientStore.js";
import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { withCardsHome } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { PUB, TODAY_DATE, ledgerRoutes } from "../../cardTransactions/__tests__/ledgerFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * "Lançar estorno" do painel da compra no App REAL (BUG-08): a tela de Cartões real (CardDetailPage → CardActionsHost → PurchasePanel)
 * recebe do `App` as props que ele de fato monta (`cardScreenProps`); só a Nova transação é um dublê que guarda o que recebeu.
 * Nada aqui entrega `{ transactionId, … }` na mão: o formato sai do clique.
 */
const seen = vi.hoisted(() => ({ modal: null }));
vi.mock("../../novaTransacao/NovaTransacaoModal.jsx", () => ({
  NovaTransacaoModal: (props) => { seen.modal = props; return null; },
}));

let server;
let routes;
beforeEach(() => {
  seen.modal = null;
  clearRequestMemory();
  window.localStorage.clear();
  window.sessionStorage.clear();
  viewedClientStore.clear();
  setWidth(1280);
  server = createFakeServer();
  routes = withCardsHome(ledgerRoutes());
  // Os pedidos do cartão vão para as rotas do Extrato; o resto (sessão, organizações) segue no servidor falso do harness.
  server.override = async (request) => {
    const path = String(request.url).replace(/^https?:\/\/[^/]+/, "").replace(/^\/v1/, "");
    if (/^\/(users|memberships|organizations|consultant)/.test(path)) return undefined;
    const route = routes.find((r) => (!r.method || r.method === request.method) && r.match.test(path));
    if (!route) return undefined;
    const out = await route.reply({ method: request.method, path, params: request.params ?? {}, data: undefined });
    return { status: out.status, data: out.data };
  };
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const rowOf = (name) => screen.getAllByTestId("ledger-row").find((r) => r.textContent.includes(name));

async function openPanelOf(name) {
  const app = await openApp(`/cards/${PUB}/transactions`);
  await waitFor(() => expect(screen.getAllByTestId("ledger-row").length).toBeGreaterThan(5), { timeout: 4000 });
  fireEvent.click(within(rowOf(name)).getByRole("button", { name: `Abrir ${name}` }));
  const panel = await screen.findByRole("dialog", { name });
  return { app, panel };
}

describe("Extrato → painel da compra → Lançar estorno, pelo App", () => {
  it("abre a Nova transação como estorno ligado à compra clicada (valor, cartão, descrição, categoria) e põe a compra na URL", async () => {
    const { app, panel } = await openPanelOf("Mercado");
    fireEvent.click(within(panel).getByRole("button", { name: /Lançar estorno/ }));
    await waitFor(() => expect(seen.modal?.open).toBe(true));
    expect(seen.modal.preConfig).toMatchObject({
      tipo: "despesa", isEstorno: true, method: "credito", cartaoId: PUB, refundOfTransactionId: 906, valorInicial: 230, cat: "Alimentação",
    });
    expect(seen.modal.preConfig.refundLinkedTx).toMatchObject({ id: 906, desc: "Mercado", val: 230, cat: "Alimentação", dateLabel: "06/11/2026" });
    expect(app.router.state.location.search).toMatchObject({ fc_modal: "new-refund", fc_tx: "906" });
  });

  it("compra parcelada: o valor do estorno é o da compra inteira (parcela × número de parcelas)", async () => {
    const { panel } = await openPanelOf("Notebook");
    fireEvent.click(within(panel).getByRole("button", { name: /Lançar estorno/ }));
    await waitFor(() => expect(seen.modal?.open).toBe(true));
    expect(seen.modal.preConfig).toMatchObject({ refundOfTransactionId: 909, valorInicial: 4899, refundLinkedTx: { id: 909, val: 4899 } });
  });
});

describe("Tela inicial de Cartões → painel da compra → Lançar estorno, pelo App", () => {
  it("a tela inicial também entrega o pedido ao App (antes recebia uma prop que o App não montava)", async () => {
    await openApp(`/cards?card=${PUB}`);
    const recent = await waitFor(() => { const block = document.querySelector('[data-block="recent"]'); expect(block?.querySelector("[data-purchase='906']")).toBeTruthy(); return block; }, { timeout: 4000 });
    fireEvent.click(recent.querySelector("[data-purchase='906']"));
    const panel = await screen.findByRole("dialog", { name: "Mercado" });
    fireEvent.click(within(panel).getByRole("button", { name: /Lançar estorno/ }));
    await waitFor(() => expect(seen.modal?.open).toBe(true));
    expect(seen.modal.preConfig).toMatchObject({ isEstorno: true, refundOfTransactionId: 906, cartaoId: PUB });
  });
});

describe("Estorno lançado: aviso com Desfazer (T161, BUG-09)", () => {
  const deletes = () => server.requests.filter((r) => r.method === "DELETE").map((r) => r.url);

  it("depois de lançar o estorno de uma compra, a tela do cartão avisa 'Estorno lançado' e o Desfazer apaga o estorno criado", async () => {
    const { panel } = await openPanelOf("Mercado");
    fireEvent.click(within(panel).getByRole("button", { name: /Lançar estorno/ }));
    await waitFor(() => expect(seen.modal?.open).toBe(true));
    await act(async () => { await seen.modal.onRefundCreated({ id: 4321, credit_card_id: 1 }); });
    expect(await screen.findByText("Estorno lançado")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(deletes()).toEqual(["/transactions/4321"]));
    await waitFor(() => expect(screen.queryByText("Estorno lançado")).toBeNull());
  });

  it("pelo ⋯ da aba (sem compra ligada) o aviso também sai", async () => {
    await openApp(`/cards/${PUB}/invoices/2026/11`);
    const more = await screen.findByRole("button", { name: "Mais ações: Faturas" }, { timeout: 4000 });
    await waitFor(() => expect(more.disabled).toBe(false), { timeout: 4000 });
    fireEvent.click(more);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Lançar estorno" }));
    await waitFor(() => expect(seen.modal?.open).toBe(true));
    await act(async () => { await seen.modal.onRefundCreated({ id: 55, credit_card_id: 1 }); });
    expect(await screen.findByText("Estorno lançado")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Desfazer" })).toBeTruthy();
  });

  it("estorno lançado de fora das telas de cartão (+ Nova transação do topo) não avisa a tela de cartão", async () => {
    await openPanelOf("Mercado");
    // O painel da compra está aberto, mas ninguém pediu estorno por ele: a Nova transação nasce do topo.
    await act(async () => { await seen.modal.onRefundCreated({ id: 77, credit_card_id: 1 }); });
    expect(screen.queryByText("Estorno lançado")).toBeNull();
  });

  it("estorno de CONTA (sem cartão), mesmo lançado pela tela de cartões, não avisa", async () => {
    const { panel } = await openPanelOf("Mercado");
    fireEvent.click(within(panel).getByRole("button", { name: /Lançar estorno/ }));
    await waitFor(() => expect(seen.modal?.open).toBe(true));
    await act(async () => { await seen.modal.onRefundCreated({ id: 78, credit_card_id: null }); });
    expect(screen.queryByText("Estorno lançado")).toBeNull();
  });

  it("o pedido de estorno vale para UM lançamento: fechou o painel e lançou outro por fora, não avisa", async () => {
    const { panel } = await openPanelOf("Mercado");
    fireEvent.click(within(panel).getByRole("button", { name: /Lançar estorno/ }));
    await waitFor(() => expect(seen.modal?.open).toBe(true));
    await act(async () => { seen.modal.onClose(); });
    await act(async () => { await seen.modal.onRefundCreated({ id: 79, credit_card_id: 1 }); });
    expect(screen.queryByText("Estorno lançado")).toBeNull();
  });

  it("fechou o estorno pelo voltar do navegador (pela URL) e lançou um de cartão pelo topo: não avisa", async () => {
    const { app, panel } = await openPanelOf("Mercado");
    fireEvent.click(within(panel).getByRole("button", { name: /Lançar estorno/ }));
    await waitFor(() => expect(seen.modal?.open).toBe(true));
    // A URL perde o `fc_modal` (o que o voltar do navegador faz): o modal fecha sem passar pelo `onClose`.
    await app.go(`/cards/${PUB}/transactions`);
    await waitFor(() => expect(seen.modal?.open).toBe(false));
    await act(async () => { await seen.modal.onRefundCreated({ id: 80, credit_card_id: 1 }); });
    expect(screen.queryByText("Estorno lançado")).toBeNull();
  });

  it("sem id no que o servidor devolveu, não há o que desfazer: sem aviso inventado", async () => {
    const { panel } = await openPanelOf("Mercado");
    fireEvent.click(within(panel).getByRole("button", { name: /Lançar estorno/ }));
    await waitFor(() => expect(seen.modal?.open).toBe(true));
    await act(async () => { await seen.modal.onRefundCreated({}); });
    expect(screen.queryByText("Estorno lançado")).toBeNull();
  });
});

describe("Tela inicial → painel da compra → Excluir a compra, pelo App", () => {
  it("exclui (DELETE), avisa com Desfazer e o Desfazer restaura da lixeira (POST restore)", async () => {
    await openApp(`/cards?card=${PUB}`);
    const recent = await waitFor(() => { const block = document.querySelector('[data-block="recent"]'); expect(block?.querySelector("[data-purchase='906']")).toBeTruthy(); return block; }, { timeout: 4000 });
    fireEvent.click(recent.querySelector("[data-purchase='906']"));
    const panel = await screen.findByRole("dialog", { name: "Mercado" });
    fireEvent.click(within(panel).getByRole("button", { name: /Excluir a compra/ }));
    await waitFor(() => expect(server.requests.filter((r) => r.method === "DELETE").map((r) => r.url)).toEqual(["/transactions/906"]));
    expect(await screen.findByText("Lançamento excluído")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(server.requests.filter((r) => r.method === "POST" && /restore$/.test(r.url)).map((r) => r.url)).toEqual(["/transactions/trash/trash-906/restore"]));
    await waitFor(() => expect(screen.queryByText("Lançamento excluído")).toBeNull());
  });
});
