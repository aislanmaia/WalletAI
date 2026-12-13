// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { TODAY_DATE } from "./ledgerFixture.js";
import { mountLedger, text } from "./ledgerHarness.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let ctx;
beforeEach(() => { clearRequestMemory(); localStorage.clear(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); ctx?.http.uninstall(); vi.useRealTimers(); });

const legend = async (name) => within(await screen.findByTestId("recorte-summary")).findByRole("button", { name: `Filtrar por ${name}` });
const weekBar = async (label) => screen.findByRole("button", { name: new RegExp(`^Semana ${label}:`) });
const listCalls = () => ctx.http.calls.filter((c) => c.path === "/transactions");
const lastList = () => listCalls().at(-1).params;
const ids = () => screen.getAllByTestId("ledger-row").map((r) => r.getAttribute("data-row-id"));
const waitRows = async (n) => waitFor(() => expect(screen.getAllByTestId("ledger-row")).toHaveLength(n));

describe("Clicar filtra (N35): categoria e semana somam, clicar de novo tira", () => {
  it("categoria: chip neutro, lista de 4, '4 lançamentos · R$ 509,15 · Alimentação' e o resumo 'de R$ 1.638,25'", async () => {
    ctx = mountLedger();
    fireEvent.click(await legend("Alimentação"));
    expect(await screen.findByRole("button", { name: "Remover filtro Alimentação" })).toBeTruthy();
    await waitRows(4);
    expect(lastList()).toMatchObject({ invoice_id: 111, category: "cat-food" });
    await waitFor(() => expect(text(screen.getByTestId("ledger-count"))).toBe("4 lançamentos · R$ 509,15 · Alimentação"));
    const summary = screen.getByTestId("recorte-summary");
    await within(summary).findByText("Filtrando · 4 lançamentos");
    expect(text(within(summary).getByTestId("recorte-total"))).toBe("R$ 509,15");
    expect(text(summary)).toContain("de R$ 1.638,25");
    // o card clicado mantém as opções: a escolhida marcada e as outras esmaecidas, com o valor do recorte inteiro
    expect((await legend("Alimentação")).getAttribute("aria-pressed")).toBe("true");
    expect((await legend("Saúde")).getAttribute("aria-pressed")).toBe("false");
  });

  it("clicar de novo na mesma categoria tira o chip e volta a lista inteira", async () => {
    ctx = mountLedger();
    fireEvent.click(await legend("Alimentação"));
    await waitRows(4);
    fireEvent.click(await legend("Alimentação"));
    await waitRows(10);
    expect(screen.queryByRole("button", { name: "Remover filtro Alimentação" })).toBeNull();
  });

  it("semana soma com a categoria: pede só compras avulsas dentro das datas; 'Limpar 2' tira os dois e mantém a fatura", async () => {
    ctx = mountLedger();
    fireEvent.click(await legend("Alimentação"));
    await waitRows(4);
    fireEvent.click(await weekBar("02–08/11"));
    await screen.findByRole("button", { name: "Remover filtro Semana 02–08/11" });
    await waitRows(2);
    expect(ids()).toEqual(["906", "907"]);
    expect(lastList()).toMatchObject({ invoice_id: 111, category: "cat-food", date_start: "2026-11-02", date_end: "2026-11-08", commitment_kind: "one_off" });
    fireEvent.click(screen.getByRole("button", { name: "Limpar 2" }));
    await waitRows(10);
    expect(screen.queryByRole("button", { name: /Remover filtro/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Recorte de tempo: Fatura de novembro/ })).toBeTruthy();
  });

  it("só a semana: o cabeçalho diz 'Semana 02–08/11 · 3 lançamentos' e a barra escolhida mostra o valor", async () => {
    ctx = mountLedger();
    const bar = await weekBar("02–08/11");
    fireEvent.click(bar);
    const summary = screen.getByTestId("recorte-summary");
    await within(summary).findByText("Semana 02–08/11 · 3 lançamentos");
    expect(text(within(summary).getByTestId("recorte-total"))).toBe("R$ 467,36");
    expect((await weekBar("02–08/11")).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(await weekBar("02–08/11"));
    await waitRows(10);
  });

  it("sem gasto na semana: categoria sem compra naquela semana fica 'R$ 0,00' (zero conhecido) na legenda", async () => {
    ctx = mountLedger();
    fireEvent.click(await weekBar("16–22/11"));
    await waitRows(2);
    fireEvent.click(await legend("Saúde"));
    await waitFor(async () => expect(text(await legend("Lazer"))).toBe("LazerR$ 0,00›"));
    expect(text(await legend("Saúde"))).toBe("SaúdeR$ 133,94✕");
  });
});

describe("↶ Desfazer filtro e ↷ Refazer filtro (pilha da N35)", () => {
  it("desfaz um passo por vez, refaz, e um passo novo esvazia o refazer", async () => {
    ctx = mountLedger();
    const undo = await screen.findByRole("button", { name: "Desfazer filtro" });
    const redo = screen.getByRole("button", { name: "Refazer filtro" });
    expect(undo.getAttribute("aria-disabled")).toBe("true");
    expect(redo.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(await legend("Alimentação"));
    await waitRows(4);
    fireEvent.click(await weekBar("02–08/11"));
    await waitRows(2);
    fireEvent.click(undo);
    await waitRows(4);
    expect(screen.queryByRole("button", { name: "Remover filtro Semana 02–08/11" })).toBeNull();
    expect(redo.getAttribute("aria-disabled")).toBe("false");
    fireEvent.click(redo);
    await waitRows(2);
    fireEvent.click(undo);
    fireEvent.click(await legend("Alimentação"));
    await waitRows(10);
    expect(redo.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(undo);
    await waitRows(4);
  });
});

describe("Estados do resumo e da lista (§5): erro não é vazio e 'Tentar de novo' refaz só aquele pedido", () => {
  it("o resumo falha e a lista continua; vazio diz 'Nenhum lançamento neste recorte.'", async () => {
    let bad = true;
    const { fail, ok } = await import("../../cards/model/hooks/__tests__/httpDouble.js");
    const { summaryOf } = await import("./ledgerFixture.js");
    ctx = mountLedger({ routes: { summary: (call) => (bad ? fail(500) : ok(summaryOf(call.params))) } });
    expect((await screen.findAllByText("Não foi possível carregar o resumo.")).length).toBeGreaterThan(0);
    await waitRows(10);
    const listBefore = listCalls().length;
    bad = false;
    fireEvent.click(within(screen.getByTestId("recorte-summary")).getByRole("button", { name: "Tentar de novo" }));
    await within(screen.getByTestId("recorte-summary")).findByText("Total movimentado no recorte");
    expect(listCalls().length).toBe(listBefore);
  });

  it("a lista falha: 'Não foi possível carregar os lançamentos.' (nunca vazio) e o resumo fica", async () => {
    const { fail } = await import("../../cards/model/hooks/__tests__/httpDouble.js");
    ctx = mountLedger({ routes: { list: () => fail(500) } });
    expect(await screen.findByText("Não foi possível carregar os lançamentos.")).toBeTruthy();
    expect(screen.queryByText("Nenhum lançamento neste recorte.")).toBeNull();
    await within(await screen.findByTestId("recorte-summary")).findByText("Total movimentado no recorte");
  });

  it("recorte sem lançamento: 'Nenhum lançamento neste recorte.'", async () => {
    ctx = mountLedger({ routes: { rows: [] } });
    await waitFor(() => expect(screen.getAllByText("Nenhum lançamento neste recorte.")).toHaveLength(2)); // o resumo e a lista dizem o mesmo
  });
});

describe("Categoria + semana: resumo e pedido do resumo (N35, D52)", () => {
  it("'Filtrando · 2 lançamentos' com R$ 367,36 e a categoria no pedido de /transactions/summary", async () => {
    ctx = mountLedger();
    fireEvent.click(await legend("Alimentação"));
    await waitRows(4);
    fireEvent.click(await weekBar("02–08/11"));
    await waitRows(2);
    const summary = within(screen.getByTestId("recorte-summary"));
    await waitFor(() => expect(text(screen.getByTestId("recorte-summary"))).toContain("Filtrando · 2 lançamentos"));
    expect(text(screen.getByTestId("recorte-total"))).toBe("R$ 367,36");
    expect(summary.getByText(/^de R\$ 1\.638,25/)).toBeTruthy();
    const asked = ctx.http.calls.filter((c) => c.path === "/transactions/summary").map((c) => c.params);
    expect(asked.some((p) => p.category === "cat-food" && p.date_start === "2026-11-02" && p.date_end === "2026-11-08")).toBe(true);
  });
});
