// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardHomePage } from "../CardHomePage.jsx";
import { TODAY, loja, massRoutes, principal, travel } from "./homeMass.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY); window.innerWidth = 1440; window.innerHeight = 900; });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

/** Servidor com estado: DELETE tira o cartão da lista; PATCH {archived} o marca arquivado. */
function stateful() {
  const state = { cards: [principal, loja, travel] };
  const routes = [
    { method: "GET", match: /\/credit-cards$/, reply: () => ok(state.cards) },
    { method: "GET", match: /\/credit-cards\/\d+\/counts$/, reply: () => ok({ invoices_count: 3, purchases_count: 42 }) },
    { method: "DELETE", match: /\/credit-cards\/\d+$/, reply: (c) => { const id = Number(c.path.match(/credit-cards\/(\d+)/)[1]); state.cards = state.cards.filter((x) => x.id !== id); return { status: 204, data: null }; } },
    { method: "PATCH", match: /\/credit-cards\/\d+$/, reply: (c) => { const id = Number(c.path.match(/credit-cards\/(\d+)/)[1]); state.cards = state.cards.map((x) => (x.id === id ? { ...x, ...c.data, archived_at: c.data.archived ? "2026-11-27T10:00:00" : null } : x)); return ok(state.cards.find((x) => x.id === id)); } },
  ];
  return { state, routes };
}
const mount = (props = {}) => render(<CardHomePage organizationId="org-1" navigate={() => {}} {...props} />);
const openSettings = async (name) => {
  fireEvent.click(await screen.findByLabelText(`Ajustes do cartão ${name}`));
  fireEvent.click(await screen.findByRole("menuitem", { name: /Editar cartão/ }));
};

describe("excluir e arquivar pela tela inicial (TI.101–TI.106, D93, D95)", () => {
  it("Ajustes → Excluir cartão → confirma: DELETE do cartão certo e ele some da carteira e dos totais", async () => {
    const s = stateful();
    http = installHttp([...s.routes, ...massRoutes({ overdue: ok({ count: 0, total_amount: null, by_currency: [], oldest_due_date: null, items: [] }) })]);
    mount({ urlCard: "p3" });
    await screen.findByLabelText("Carteira com 3 cartões");
    await waitFor(() => expect(screen.getByLabelText("Fatura do cartão em foco").textContent).toContain("Travel"));
    await openSettings("Travel");
    const edit = await screen.findByLabelText("Editar cartão");
    fireEvent.click(within(edit).getByText("Excluir cartão"));
    const confirm = await screen.findByLabelText(/Excluir Travel/);
    await waitFor(() => expect(confirm.textContent).toContain("3 faturas"));
    fireEvent.click(within(confirm).getByRole("button", { name: "Excluir cartão" }));
    await waitFor(() => expect(http.calls.some((c) => c.method === "DELETE" && c.path === "/credit-cards/3")).toBe(true));
    await screen.findByLabelText("Carteira com 2 cartões");
    expect(screen.queryByLabelText(/^Travel ••1093/)).toBeNull();
    await waitFor(() => expect(document.querySelector('[data-block="payable"]').textContent).toMatch(/2 faturas/));
  });

  it("na confirmação, 'arquivar' abre 'Arquivar {cartão}?' do host", async () => {
    const s = stateful();
    http = installHttp([...s.routes, ...massRoutes()]);
    mount({ urlCard: "p3" });
    await screen.findByLabelText("Carteira com 3 cartões");
    await openSettings("Travel");
    fireEvent.click(within(await screen.findByLabelText("Editar cartão")).getByText("Excluir cartão"));
    const confirm = await screen.findByLabelText(/Excluir Travel/);
    fireEvent.click(within(confirm).getByText("arquivar"));
    await screen.findByLabelText(/Arquivar Travel/);
    expect(screen.queryByLabelText("Editar cartão")).toBeNull();
    expect(screen.queryByLabelText(/Excluir Travel/)).toBeNull();
  });

  it("'Cartões arquivados (1) ›' abre a gaveta do host com o cartão arquivado", async () => {
    const s = stateful();
    s.state.cards = [principal, loja, { ...travel, archived_at: "2026-10-01T00:00:00" }];
    http = installHttp([...s.routes, ...massRoutes()]);
    mount({ urlCard: "p1" });
    fireEvent.click(await screen.findByText(/Cartões arquivados \(1\)/));
    const panel = await screen.findByLabelText(/Cartões arquivados/, { selector: "[role=dialog], [role=complementary], aside, div" });
    await waitFor(() => expect(panel.textContent).toContain("Travel"));
  });
});
