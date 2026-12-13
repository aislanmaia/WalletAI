// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { ROWS, TODAY_DATE } from "./ledgerFixture.js";
import { mountLedger, text } from "./ledgerHarness.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let ctx;
beforeEach(() => { clearRequestMemory(); localStorage.clear(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); ctx?.http.uninstall(); vi.useRealTimers(); window.history.replaceState({}, "", "/"); });

const waitRows = (n) => waitFor(() => expect(screen.getAllByTestId("ledger-row")).toHaveLength(n));
const box = (name) => screen.getByRole("checkbox", { name: `Selecionar ${name}` });
const boxes = (name) => screen.getAllByRole("checkbox", { name: `Selecionar ${name}` });

/** A compra de 10 parcelas de R$ 489,90 (série s1): ago/26 a mai/27, as três primeiras em faturas PAGAS (ago, set, out). */
const MONTHS = [[2026, 8], [2026, 9], [2026, 10], [2026, 11], [2026, 12], [2027, 1], [2027, 2], [2027, 3], [2027, 4], [2027, 5]];
const SERIES = MONTHS.map(([year, month], i) => ({
  ...ROWS[8], id: 1001 + i, series_id: "s1", invoice: { id: i === 3 ? 111 : 100 + i, year, month }, date: `${year}-${String(month).padStart(2, "0")}-03T12:00:00`,
  installment_info: [{ installment_number: i + 1, total_installments: 10, amount: 489.9, due_date: `${year}-${String(month).padStart(2, "0")}-12`, purchase_date: null }],
}));
const withSeries = [ROWS[0], ...SERIES];
const SERIES_TRASH = (id) => (id >= 1001 && id <= 1010 ? { trash_id: "trash-serie", transaction_ids: SERIES.map((r) => r.id) } : { trash_id: `trash-${id}`, transaction_ids: [id] });

describe("Excluir em lote: falha no meio (o erro traz .trashIds)", () => {
  it("2 compras: o servidor apaga a 1ª e falha na 2ª; o aviso diz a falha, oferece o Desfazer e ele restaura a 1ª; a lista recarrega", async () => {
    ctx = mountLedger({ routes: { extra: [{ method: "DELETE", match: /^\/transactions\/904$/, reply: () => ({ status: 500, data: {} }) }] } });
    await waitRows(10);
    fireEvent.click(box("iFood")); fireEvent.click(box("Feira"));
    const lists = () => ctx.http.calls.filter((c) => c.path === "/transactions").length;
    const before = lists();
    fireEvent.click(screen.getByRole("button", { name: "Excluir 2" }));
    await waitFor(() => expect(document.body.textContent).toContain("Não foi possível excluir todos os lançamentos"));
    expect(ctx.deleted()).toEqual([901, 904]);
    await waitFor(() => expect(lists()).toBeGreaterThan(before));
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(ctx.restored()).toEqual(["trash-901"]));
  });
});

describe("Excluir: o passo que o servidor recusou (422)", () => {
  const MESSAGE = "Este lançamento é o aporte de uma meta. Desfaça o aporte na meta antes de excluí-lo.";
  it("aporte de meta: o aviso mostra a mensagem do servidor (não o genérico), sem Desfazer", async () => {
    ctx = mountLedger({ routes: { extra: [{ method: "DELETE", match: /^\/transactions\/901$/, reply: () => ({ status: 422, data: { detail: { message: MESSAGE } } }) }] } });
    await waitRows(10);
    fireEvent.click(box("iFood"));
    fireEvent.click(screen.getByRole("button", { name: "Excluir 1" }));
    expect(await screen.findByText(MESSAGE)).toBeTruthy();
    expect(screen.queryByText("Não foi possível salvar")).toBeNull();
    expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull();
  });
});

describe("Excluir em lote: faturas pagas pelo inventário da série (N36a)", () => {
  it("uma parcela marcada: a compra INTEIRA conta; as 3 faturas pagas aparecem com o total novo e nada é excluído antes de confirmar", async () => {
    ctx = mountLedger({ url: "?fc_inv=2026-11", routes: { rows: withSeries } });
    await waitRows(2);
    fireEvent.click(boxes("Notebook")[0]);
    fireEvent.click(screen.getByRole("button", { name: "Excluir 1" }));
    const dialog = await screen.findByRole("dialog", { name: "Excluir 1 lançamento?" });
    const body = text(dialog);
    expect(body).toMatch(/A fatura de agosto \(paga\) passa a somar R\$\s1\.012,10\./);
    expect(body).toMatch(/A fatura de setembro \(paga\) passa a somar R\$\s810,10\./);
    expect(body).toMatch(/A fatura de outubro \(paga\) passa a somar R\$\s674,40\./);
    expect(body).not.toContain("novembro (paga)");
    expect(ctx.deleted()).toEqual([]);
  });

  it("sem como saber (inventário incompleto): pergunta SEM linhas de efeito", async () => {
    ctx = mountLedger({ url: "?fc_inv=2026-11", routes: { rows: [ROWS[0], SERIES[3]] } });
    await waitRows(2);
    fireEvent.click(boxes("Notebook")[0]);
    fireEvent.click(screen.getByRole("button", { name: "Excluir 1" }));
    const dialog = await screen.findByRole("dialog", { name: "Excluir 1 lançamento?" });
    expect(text(dialog)).not.toContain("passa a somar");
    expect(ctx.deleted()).toEqual([]);
  });

  it("série sem fatura paga (da aberta em diante): exclui direto, sem janela, pelo inventário", async () => {
    const later = SERIES.map((r, i) => ({ ...r, invoice: { id: i === 0 ? 111 : 300 + i, year: 2026 + Math.floor((10 + i) / 12), month: ((10 + i) % 12) + 1 } }));
    ctx = mountLedger({ url: "?fc_inv=2026-11", routes: { rows: [ROWS[0], ...later] } });
    await waitRows(2);
    fireEvent.click(boxes("Notebook")[0]);
    fireEvent.click(screen.getByRole("button", { name: "Excluir 1" }));
    await waitFor(() => expect(ctx.deleted()).toEqual([1001]));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("estorno numa fatura paga: o sinal é o contrário (excluir o estorno SOBE a fatura)", async () => {
    const refund = { ...ROWS[1], id: 950, type: "refund", description: "Estorno Loja", value: { amount: "50.00", currency: "BRL" }, invoice: { id: 110, year: 2026, month: 10 } };
    ctx = mountLedger({ routes: { rows: [...ROWS, refund] } });
    await waitRows(10);
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar por descrição" }), { target: { value: "Estorno" } });
    await waitRows(1);
    fireEvent.click(box("Estorno Loja"));
    fireEvent.click(screen.getByRole("button", { name: "Excluir 1" }));
    const dialog = await screen.findByRole("dialog", { name: "Excluir 1 lançamento?" });
    expect(text(dialog)).toMatch(/A fatura de outubro \(paga\) passa a somar R\$\s1\.214,30\./);
  });

  it("duas parcelas da MESMA série: um DELETE só (a compra leva as duas) e o Desfazer restaura a lixeira uma vez, sem repetir", async () => {
    ctx = mountLedger({ routes: { rows: withSeries, trashOf: SERIES_TRASH } });
    await waitRows(2);
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar por descrição" }), { target: { value: "Notebook" } });
    await waitRows(10);
    const [a, b] = boxes("Notebook");
    fireEvent.click(a); fireEvent.click(b);
    fireEvent.click(screen.getByRole("button", { name: "Excluir 2" }));
    const dialog = await screen.findByRole("dialog", { name: "Excluir 2 lançamentos?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Excluir 2" }));
    await waitFor(() => expect(ctx.deleted()).toEqual([1010])); // a lista é por data desc: as marcadas são 1010 e 1009; o 2º pedido não sai
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(ctx.restored()).toEqual(["trash-serie"]));
  });
});
