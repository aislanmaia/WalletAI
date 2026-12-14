// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { TODAY_DATE } from "./ledgerFixture.js";
import { mountLedger, text } from "./ledgerHarness.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let ctx;
beforeEach(() => { clearRequestMemory(); localStorage.clear(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); ctx?.http.uninstall(); vi.useRealTimers(); window.history.replaceState({}, "", "/"); });

const waitRows = (n) => waitFor(() => expect(screen.getAllByTestId("ledger-row")).toHaveLength(n));
const lastList = () => ctx.http.calls.filter((c) => c.path === "/transactions").at(-1).params;

describe("Chegada por atalho da aba Faturas: chip, busca e destaque exatos da URL", () => {
  it("categoria + semana + linha: os dois chips, o pedido com os mesmos filtros e a linha destacada", async () => {
    ctx = mountLedger({ url: "?fc_inv=2026-11&fc_lcat=cat-food&fc_wk=2026-11-02..2026-11-08&fc_row=907" });
    await waitRows(2);
    expect(await screen.findByRole("button", { name: "Remover filtro Alimentação" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remover filtro Semana 02–08/11" })).toBeTruthy();
    expect(lastList()).toMatchObject({ invoice_id: 111, category: "cat-food", date_start: "2026-11-02", date_end: "2026-11-08" });
    const marked = screen.getAllByTestId("ledger-row").filter((r) => r.getAttribute("data-highlighted") === "true");
    expect(marked.map((r) => r.getAttribute("data-row-id"))).toEqual(["907"]);
  });

  it("fc_inv de outra fatura abre aquela fatura; o desfazer começa vazio (a chegada não é um passo)", async () => {
    ctx = mountLedger({ url: "?fc_inv=2026-10" });
    expect(await screen.findByText("Extrato da fatura de outubro")).toBeTruthy();
    await waitFor(() => expect(lastList().invoice_id).toBe(110));
    expect(screen.getByRole("button", { name: "Desfazer filtro" }).getAttribute("aria-disabled")).toBe("true");
  });

  it("fc_kind=installment: chip 'Parcelas' e o pedido só de parceladas", async () => {
    ctx = mountLedger({ url: "?fc_inv=2026-11&fc_kind=installment" });
    await waitRows(2);
    expect(await screen.findByRole("button", { name: "Remover filtro Parcelas" })).toBeTruthy();
    expect(lastList().commitment_kind).toBe("installment");
  });

  it("URL inválida (fatura 2026-13, semana invertida) abre sem recorte inventado", async () => {
    ctx = mountLedger({ url: "?fc_inv=2026-13&fc_wk=2026-11-09..2026-11-02" });
    await waitRows(10);
    expect(screen.queryByRole("button", { name: /Remover filtro/ })).toBeNull();
  });
});

describe("Aba Extrato: 'Exibição'", () => {
  it("agrupa por data (dia mais recente primeiro), guarda a escolha e desabilita o agrupamento fora da ordem por data", async () => {
    ctx = mountLedger();
    await waitRows(10);
    fireEvent.click(screen.getByRole("button", { name: "Exibição" }));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Agrupar por data" }));
    const days = await screen.findAllByTestId("day-group");
    expect(days.map(text).slice(0, 2)).toEqual(["27 nov. · 1 itemR$ 71,82", "19 nov. · 1 itemR$ 50,97"]);
    expect(JSON.parse(localStorage.getItem("fincla:transactions:list-prefs")).grouped).toBe(true);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Maior valor" }));
    await waitFor(() => expect(lastList()).toMatchObject({ sort_by: "value", sort_order: "desc" }));
    await waitFor(() => expect(screen.queryByTestId("day-group")).toBeNull());
    expect(screen.getByRole("menuitemradio", { name: "Agrupar por data" }).hasAttribute("disabled")).toBe(true);
    expect(within(screen.getByRole("menu", { name: "Exibição da lista" })).getByText("Agrupar por data só vale ordenando por data")).toBeTruthy();
  });
});
