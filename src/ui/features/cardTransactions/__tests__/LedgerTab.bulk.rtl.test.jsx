// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { ROWS, TODAY_DATE, filterRows } from "./ledgerFixture.js";
import { mountLedger, text } from "./ledgerHarness.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let ctx;
beforeEach(() => { clearRequestMemory(); localStorage.clear(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); ctx?.http.uninstall(); vi.useRealTimers(); window.history.replaceState({}, "", "/"); });

const waitRows = (n) => waitFor(() => expect(screen.getAllByTestId("ledger-row")).toHaveLength(n));
const box = (name) => screen.getByRole("checkbox", { name: `Selecionar ${name}` });
const boxes = (name) => screen.getAllByRole("checkbox", { name: `Selecionar ${name}` });
const count = () => text(screen.getByTestId("ledger-count"));

describe("Seleção: 'N selecionados · R$ X' por moeda (D65)", () => {
  it("soma só as marcadas; a caixa não pinta a linha; 'Limpar seleção' volta ao cabeçalho", async () => {
    ctx = mountLedger();
    await waitRows(10);
    const [first, second] = boxes("Drogasil");
    fireEvent.click(first); fireEvent.click(second);
    expect(count()).toBe("2 selecionados · R$ 133,94");
    expect(screen.getAllByTestId("ledger-row").every((r) => r.style.background !== "var(--blue-light)")).toBe(true);
    expect(within(screen.getByRole("toolbar", { name: "Ações em lote" })).getAllByRole("button").map(text)).toEqual(["Trocar categoria", "Mover para outra fatura", "Exportar", "Excluir 2", "Limpar seleção"]);
    fireEvent.click(screen.getByRole("button", { name: "Limpar seleção" }));
    expect(count()).toBe("10 lançamentos · R$ 1.638,25");
  });

  it("a caixa do cabeçalho marca todas as carregadas e a soma continua por moeda (nunca junta moedas)", async () => {
    const usd = { ...(await import("./ledgerFixture.js")).ROWS[0], id: 950, description: "Amazon US", value: { amount: "5.00", currency: "USD" } };
    const { ROWS } = await import("./ledgerFixture.js");
    ctx = mountLedger({ routes: { rows: [...ROWS, usd] } });
    await waitRows(11);
    fireEvent.click(screen.getByRole("checkbox", { name: "Selecionar lançamentos carregados" }));
    expect(count()).toMatch(/^11 selecionados · R\$ 1\.638,25 \+ US\$ 5,00$/);
  });
});

describe("Excluir em lote com Desfazer (lixeira, BE-13)", () => {
  it("à vista em fatura aberta: exclui direto pelo hook real sobre o HTTP, avisa '2 lançamentos excluídos' e Desfazer restaura os mesmos", async () => {
    ctx = mountLedger();
    await waitRows(10);
    for (const b of boxes("Drogasil").slice(0, 2)) fireEvent.click(b);
    fireEvent.click(screen.getByRole("button", { name: "Excluir 2" }));
    await waitFor(() => expect(ctx.deleted()).toEqual([902, 903]));
    const undo = await screen.findByRole("button", { name: "Desfazer" });
    expect(document.body.textContent).toContain("2 lançamentos excluídos");
    fireEvent.click(undo);
    await waitFor(() => expect(ctx.restored()).toEqual(["trash-903", "trash-902"]));
  });

  it("com parcela na seleção não exclui direto: pergunta primeiro (série fora de vista) e só então exclui", async () => {
    ctx = mountLedger();
    await waitRows(10);
    fireEvent.click(box("Notebook"));
    fireEvent.click(screen.getByRole("button", { name: "Excluir 1" }));
    expect(ctx.deleted()).toEqual([]);
    const dialog = await screen.findByRole("dialog", { name: "Excluir 1 lançamento?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Excluir 1" }));
    await waitFor(() => expect(ctx.deleted()).toEqual([909]));
  });

  it("falha ao excluir: 'Não foi possível salvar', nada some e não há Desfazer", async () => {
    ctx = mountLedger({ routes: { extra: [{ method: "DELETE", match: /^\/transactions\/\d+$/, reply: () => ({ status: 500, data: {} }) }] } });
    await waitRows(10);
    fireEvent.click(box("iFood"));
    fireEvent.click(screen.getByRole("button", { name: "Excluir 1" }));
    expect(await screen.findByText("Não foi possível salvar")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull();
    expect(screen.getAllByTestId("ledger-row")).toHaveLength(10);
  });
});

describe("Seleção que sai da lista", () => {
  it("quem some da lista depois de uma gravação (aqui, a marcada some junto) sai da seleção: o cabeçalho volta à contagem, nunca '0 selecionados'", async () => {
    let gone = [];
    const list = (call) => {
      const found = filterRows(call.params, ROWS.filter((r) => !gone.includes(r.id)));
      return ok({ data: found, pagination: { total: found.length, page: 1, limit: 30, pages: 1 } });
    };
    ctx = mountLedger({ routes: { list } });
    await waitRows(10);
    fireEvent.click(box("Mercado"));
    expect(count()).toBe("1 selecionado · R$ 230,00");
    gone = [906, 907];
    fireEvent.click(within(screen.getAllByTestId("ledger-row").find((r) => text(r).includes("Padaria"))).getByRole("button", { name: "Excluir Padaria" }));
    await waitRows(8);
    await waitFor(() => expect(count()).toMatch(/^8 lançamentos · R\$ /));
    expect(screen.queryByRole("toolbar", { name: "Ações em lote" })).toBeNull();
  });
});

describe("Mover e trocar categoria em lote", () => {
  it("'Mover para outra fatura' abre a janela de mover do host com só as parcelas marcadas; sem parcela fica desabilitado", async () => {
    ctx = mountLedger();
    await waitRows(10);
    fireEvent.click(box("iFood"));
    expect(screen.getByRole("button", { name: "Mover para outra fatura" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(box("iFood"));
    fireEvent.click(box("Notebook")); fireEvent.click(box("Geladeira"));
    fireEvent.click(screen.getByRole("button", { name: "Mover para outra fatura" }));
    const dialog = await screen.findByRole("dialog");
    expect(text(dialog)).toContain("Mover 2 parcelas para outra fatura");
  });

  it("'Trocar categoria' aplica pelo lote do servidor e o Desfazer devolve a categoria de cada uma", async () => {
    const calls = [];
    ctx = mountLedger({ routes: { extra: [{ method: "PATCH", match: /^\/transactions\/bulk$/, reply: (c) => { calls.push(c.data); return ok({ count: c.data.ids.length }); } }] } });
    await waitRows(10);
    for (const b of boxes("Drogasil").slice(0, 2)) fireEvent.click(b);
    fireEvent.click(screen.getByRole("button", { name: "Trocar categoria" }));
    const dialog = await screen.findByRole("dialog", { name: "Categorizar lançamentos" });
    fireEvent.change(within(dialog).getByLabelText("Nova categoria"), { target: { value: "cat-fun" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Aplicar categoria" }));
    await waitFor(() => expect(calls).toEqual([{ ids: [902, 903], category_tag_id: "cat-fun" }]));
    expect(await screen.findByText("2 lançamentos recategorizados")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(calls.at(-1)).toEqual({ ids: [902, 903], category_tag_id: "cat-health" }));
  });
});
