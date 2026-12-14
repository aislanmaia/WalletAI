// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { TODAY_DATE } from "./ledgerFixture.js";
import { mountLedger, text } from "./ledgerHarness.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let ctx;
beforeEach(() => { clearRequestMemory(); localStorage.clear(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); ctx?.http.uninstall(); vi.useRealTimers(); });
const mount = (o) => { ctx = mountLedger(o); return ctx; };

describe("Extrato (computador): o gabarito de novembro", () => {
  it("abre na fatura de novembro; resumo do recorte com o total e a legenda na ordem do valor", async () => {
    mount();
    expect(await screen.findByText("Extrato da fatura de novembro")).toBeTruthy();
    const summary = await screen.findByTestId("recorte-summary");
    await within(summary).findByText("Total movimentado no recorte");
    expect(text(within(summary).getByTestId("recorte-total"))).toBe("R$ 1.638,25");
    const legend = within(summary).getAllByRole("button").map(text);
    expect(legend).toEqual([
      "Alimentação R$ 509,15 ›", "Compras pessoais R$ 489,90 ›", "Moradia R$ 274,17 ›", "Saúde R$ 133,94 ›", "Transporte R$ 131,09 ›", "Lazer R$ 100,00 ›",
    ].map((s) => s.replace(" R$", "R$").replace(" ›", "›")));
  });

  it("a lista: grupo 'Parcelas desta fatura' primeiro (2 itens · R$ 764,07), nenhuma linha diz 'A pagar', fim 'Você viu todos os 10 lançamentos'", async () => {
    mount();
    const group = await screen.findByTestId("parcels-group");
    expect(text(group)).toBe("Parcelas desta fatura · 2 itensR$ 764,07");
    const rows = await screen.findAllByTestId("ledger-row");
    expect(rows).toHaveLength(10);
    expect(rows.slice(0, 2).map((r) => r.getAttribute("data-row-id"))).toEqual(["909", "910"]);
    expect(document.body.textContent).not.toMatch(/A pagar|Paga\b/);
    expect(text(screen.getByTestId("ledger-footer-count"))).toBe("10 de 10 lançamentos");
    expect(document.body.textContent).toContain("Você viu todos os 10 lançamentos");
    expect(text(screen.getByTestId("ledger-count"))).toBe("10 lançamentos · R$ 1.638,25");
  });

  it("Saídas por semana: só compras avulsas (as parcelas ficam fora), semana sem compra é R$ 0,00 e o rodapé diz as parcelas", async () => {
    const { http } = mount();
    const card = await screen.findByTestId("weeks-card");
    const bars = await within(card).findAllByTestId("week-bar");
    expect(bars.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Semana 30/10–01/11: R$ 0,00", "Semana 02–08/11: R$ 467,36", "Semana 09–15/11: R$ 201,06", "Semana 16–22/11: R$ 133,94", "Semana 23–29/11, em curso: R$ 71,82",
    ]);
    expect(text(card)).toContain("Barras sólidas, previsto em tom claro · as parcelas (R$ 764,07) não entram numa semana; ficam no grupo da lista");
    expect(text(bars[4])).toContain("em curso");
    const call = http.calls.find((c) => c.path === "/transactions/summary" && c.params.commitment_kind === "one_off");
    expect(call.params).toMatchObject({ organization_id: "org-1", credit_card_id: 1, invoice_id: 111, include_breakdown: true });
  });

  it("todo pedido leva a organização do cartão e o cartão (isolamento)", async () => {
    const { http } = mount();
    await screen.findAllByTestId("ledger-row");
    await waitFor(() => expect(http.calls.some((c) => c.path === "/transactions/summary")).toBe(true));
    for (const c of http.calls.filter((c) => c.path.startsWith("/transactions"))) expect(c.params).toMatchObject({ organization_id: "org-1", credit_card_id: 1 });
  });
});
