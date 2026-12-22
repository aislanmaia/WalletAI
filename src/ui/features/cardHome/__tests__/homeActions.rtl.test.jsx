// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardHomePage } from "../CardHomePage.jsx";
import { TODAY, massRoutes, principal, travel } from "./homeMass.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY); });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

const withWrites = (extra = []) => [
  { method: "POST", match: /\/credit-cards$/, reply: (c) => ok({ ...principal, id: 9, public_id: "p9", description: c.data.description }) },
  { method: "PATCH", match: /\/credit-cards\/\d+$/, reply: (c) => ok({ ...principal, ...c.data }) },
  ...extra, ...massRoutes(),
];

describe("tela inicial: janelas e atalhos dos cartões (decisões do orquestrador)", () => {
  it("'+ Adicionar cartão' abre a janela de criação existente e salvar cria e recarrega a lista", async () => {
    http = installHttp(withWrites());
    render(<CardHomePage organizationId="org-1" navigate={() => {}} />);
    fireEvent.click(await screen.findByText("+ Adicionar cartão"));
    const dialog = await screen.findByLabelText("Adicionar cartão", { selector: "[role=dialog]" });
    fireEvent.change(within(dialog).getByLabelText("Banco / Emissor"), { target: { value: "Nubank" } });
    fireEvent.change(within(dialog).getByLabelText("Nome do cartão"), { target: { value: "Roxinho" } });
    fireEvent.change(within(dialog).getByLabelText("4 últimos dígitos"), { target: { value: "1234" } });
    fireEvent.change(within(dialog).getByLabelText("Limite total"), { target: { value: "2.000,00" } });
    fireEvent.change(within(dialog).getByLabelText("Dia do vencimento"), { target: { value: "10" } });
    fireEvent.change(within(dialog).getByLabelText("Dia do fechamento"), { target: { value: "3" } });
    // A lista vem da home de Cartões (um pedido só): recarregar a lista é pedir a home de novo.
    const before = http.count(/\/credit-cards\/home$/);
    fireEvent.click(within(dialog).getByRole("button", { name: /Adicionar cartão|Salvar/ }));
    await waitFor(() => expect(http.calls.some((c) => c.method === "POST" && c.path === "/credit-cards")).toBe(true));
    const post = http.calls.find((c) => c.method === "POST");
    expect(post.data).toMatchObject({ organization_id: "org-1", last4: "1234", due_day: 10, closing_day: 3 });
    await waitFor(() => expect(http.count(/\/credit-cards\/home$/)).toBeGreaterThan(before));
  });

  it("'⋯' (Ajustes do cartão) abre 'Editar cartão' com os dados do cartão em foco", async () => {
    http = installHttp(withWrites());
    render(<CardHomePage organizationId="org-1" navigate={() => {}} urlCard="p1" />);
    // ByLabelText em vez de ByRole+name: o nome acessível é recalculado na página inteira a cada mutação e custava 6 s, perto do orçamento de 5 s do findBy.
    fireEvent.click(await screen.findByLabelText("Ajustes do cartão Principal"));
    // Computador: o "⋯" abre a 2ª página do menu (Ajustes do cartão, sem "‹"); o dialog só abre ao escolher "Editar cartão".
    const menu = await screen.findByRole("menu", { name: "Ajustes do cartão Principal ••4821" });
    expect(within(menu).queryByText(/‹/)).toBeNull();
    fireEvent.click(within(menu).getByRole("menuitem", { name: /Editar cartão/ }));
    const dialog = await screen.findByLabelText("Editar cartão");
    expect(within(dialog).getByDisplayValue("Principal")).toBeTruthy();
    expect(within(dialog).getByDisplayValue("4821")).toBeTruthy();
  });

  it("'Informar limite' (cartão sem limite) abre 'Editar cartão' com o foco no limite e salva no cartão certo", async () => {
    http = installHttp(withWrites());
    render(<CardHomePage organizationId="org-1" navigate={() => {}} urlCard="p3" />);
    const focused = await screen.findByLabelText("Fatura do cartão em foco");
    await waitFor(() => expect(within(focused).getByText("Limite não informado")).toBeTruthy());
    fireEvent.click(within(focused).getByRole("button", { name: "Informar limite" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar cartão" });
    const limit = within(dialog).getByLabelText(/Limite total/);
    await waitFor(() => expect(document.activeElement).toBe(limit));
    fireEvent.change(limit, { target: { value: "3.000,00" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(http.calls.some((c) => c.method === "PATCH")).toBe(true));
    const patch = http.calls.find((c) => c.method === "PATCH");
    expect(patch.path).toBe(`/credit-cards/${travel.id}`);
    expect(patch.params.organization_id).toBe("org-1");
  });

  it("'+ Lançar compra' chama o atalho da Nova transação com o cartão em foco", async () => {
    http = installHttp(withWrites());
    const onNewItem = vi.fn();
    render(<CardHomePage organizationId="org-1" navigate={() => {}} urlCard="p1" onNewItem={onNewItem} />);
    const focused = await screen.findByLabelText("Fatura do cartão em foco");
    await waitFor(() => expect(within(focused).getByRole("button", { name: "+ Lançar compra" })).toBeTruthy());
    fireEvent.click(within(focused).getByRole("button", { name: "+ Lançar compra" }));
    expect(onNewItem).toHaveBeenCalledWith("p1");
  });

  it("sem nenhum cartão, o CTA do estado vazio abre a mesma janela de criação", async () => {
    http = installHttp(withWrites([{ match: /\/credit-cards$/, method: "GET", reply: () => ok([]) }]));
    render(<CardHomePage organizationId="org-1" navigate={() => {}} />);
    await screen.findByText("Você ainda não tem cartões");
    fireEvent.click(screen.getByRole("button", { name: /Adicionar cartão/ })); // o único: o do bloco central (TI.94: sem botão no topo)
    expect(await screen.findByRole("dialog", { name: "Adicionar cartão" })).toBeTruthy();
  });

  it("1 cartão: 'Últimas compras' mostra até 6 linhas (4 com mais de um cartão), a mais recente primeiro", async () => {
    const rows = Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, description: `Compra ${i}`, date: `2026-11-${String(26 - i).padStart(2, "0")}`, type: "expense", value: 10 + i, value_currency: "BRL" }));
    http = installHttp(withWrites([
      { method: "GET", match: /\/credit-cards$/, reply: () => ok([principal]) },
      { match: /\/transactions$/, reply: () => ok({ data: rows, pagination: { total: 8 } }) },
    ]));
    render(<CardHomePage organizationId="org-1" navigate={() => {}} />);
    const block = await screen.findByLabelText("Últimas compras");
    await waitFor(() => expect(block.querySelectorAll("[data-purchase]").length).toBe(6));
    expect([...block.querySelectorAll("[data-purchase]")].map((l) => l.dataset.purchase)).toEqual(["t0", "t1", "t2", "t3", "t4", "t5"]);
  });
});
