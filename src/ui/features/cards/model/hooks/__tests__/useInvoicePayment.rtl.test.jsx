// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { clearRequestMemory } from "../requestKey.js";
import { installHttp, ok, fail, hold, money, card, invoiceWire } from "./httpDouble.js";

import { useUndoNotice } from "../useUndoNotice.js";
import { useInvoicePayment } from "../useInvoicePayment.js";
import { useCardInvoice } from "../useCardInvoice.js";

let http;
beforeEach(() => clearRequestMemory());
afterEach(() => http?.uninstall());
const principal = card({ id: 1, description: "Principal", last4: "4821" });
const paidBody = { invoice_id: 9, month: "2026-11", status: "paid", paid_date: "2026-11-30", paid_account_id: 7 };
const setup = (routes, reload = []) => {
  http = installHttp(routes);
  return renderHook(() => { const notices = useUndoNotice(); const pay = useInvoicePayment({ organizationId: "o1", card: principal, notices, reload }); return { notices, pay }; });
};

describe("useInvoicePayment (BE-8)", () => {
  it("marca paga com data e conta, avisa com o texto do TO.01 e recarrega só o que pediram", async () => {
    const reload = vi.fn();
    const { result } = setup([{ method: "PATCH", match: /mark-paid$/, reply: () => ok(paidBody) }], [reload]);
    await act(async () => { await result.current.pay.markPaid({ year: 2026, month: 11, paidDate: "2026-11-30", accountId: 7 }); });
    const call = http.calls.find((c) => /mark-paid$/.test(c.path));
    expect(call.path).toBe("/credit-cards/1/invoices/2026/11/mark-paid");
    expect(call.data).toEqual({ paid_date: "2026-11-30", account_id: 7 });
    expect(call.params.organization_id).toBe("o1");
    expect(result.current.notices.notice.text).toBe("Fatura de novembro do Principal marcada como paga");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(http.calls).toHaveLength(1);
  });
  it("Desfazer chama unmark-paid e recarrega", async () => {
    const reload = vi.fn();
    const { result } = setup([
      { method: "PATCH", match: /\/mark-paid$/, reply: () => ok(paidBody) },
      { method: "PATCH", match: /\/unmark-paid$/, reply: () => ok({ ...paidBody, status: "open", paid_date: null, paid_account_id: null }) },
    ], [reload]);
    await act(async () => { await result.current.pay.markPaid({ year: 2026, month: 11, paidDate: "2026-11-30", accountId: 7 }); });
    await act(async () => { await result.current.notices.undo(); });
    expect(http.calls.map((c) => c.path.split("/").pop())).toEqual(["mark-paid", "unmark-paid"]);
    expect(http.calls[1].path).toBe("/credit-cards/1/invoices/2026/11/unmark-paid");
    expect(reload).toHaveBeenCalledTimes(2);
    expect(result.current.notices.notice).toBeNull();
  });
  it.each([
    [{ status: 409, data: { detail: { error: "INVOICE_ALREADY_PAID" } } }, "Esta fatura já está marcada como paga."],
    [{ status: 422, data: { detail: { error: "INVOICE_PAYMENT_ACCOUNT_INVALID" } } }, "Não foi possível marcar a fatura como paga. Tente novamente."],
    [fail(500), "Não foi possível marcar a fatura como paga. Tente novamente."],
  ])("erro %#: mensagem da §6, sem aviso e sem recarregar", async (reply, message) => {
    const reload = vi.fn();
    const { result } = setup([{ method: "PATCH", match: /mark-paid$/, reply: () => reply }], [reload]);
    await act(async () => { await result.current.pay.markPaid({ year: 2026, month: 11, paidDate: "2026-11-30", accountId: 7 }); });
    expect(result.current.pay.error).toBe(message);
    expect(result.current.notices.notice).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });
  it("desfazer pagamento (menu): sucesso recarrega; fatura não paga mostra a mensagem", async () => {
    const reload = vi.fn();
    let n = 0;
    const { result } = setup([{ match: /\/unmark-paid$/, reply: () => (n++ === 0 ? ok({ ...paidBody, status: "open" }) : { status: 409, data: { detail: { error: "INVOICE_NOT_PAID" } } }) }], [reload]);
    await act(async () => { await result.current.pay.unmarkPaid({ year: 2026, month: 11 }); });
    expect(reload).toHaveBeenCalledTimes(1);
    await act(async () => { await result.current.pay.unmarkPaid({ year: 2026, month: 11 }); });
    expect(result.current.pay.error).toBe("Esta fatura não está marcada como paga.");
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("2º clique com o pedido em voo não duplica o pagamento", async () => {
    const gate = hold();
    const { result } = setup([{ match: /mark-paid$/, reply: () => gate.reply() }]);
    let p1;
    act(() => { p1 = result.current.pay.markPaid({ year: 2026, month: 11, paidDate: "2026-11-30", accountId: 7 }); });
    await act(async () => { await result.current.pay.markPaid({ year: 2026, month: 11, paidDate: "2026-11-30", accountId: 7 }); });
    await act(async () => { gate.release(ok(paidBody)); await p1; });
    expect(http.count(/mark-paid$/)).toBe(1);
  });
  it("revisitar a fatura depois de pagar não mostra o número de antes (memória esquecida)", async () => {
    const inv = (status) => ok(invoiceWire({ month: "2026-11", status }));
    let status = "open";
    http = installHttp([
      { match: /\/invoices\/2026\/11$/, reply: () => inv(status) },
      { match: /\/mark-paid$/, reply: () => { status = "paid"; return ok({ ...paidBody }); } },
    ]);
    const { result } = renderHook(() => {
      const notices = useUndoNotice();
      const invoice = useCardInvoice({ organizationId: "o1", card: principal, year: 2026, month: 11, today: "2026-12-01" });
      const pay = useInvoicePayment({ organizationId: "o1", card: principal, notices, reload: [invoice.reload] });
      return { invoice, pay };
    });
    await waitFor(() => expect(result.current.invoice.status).toBe("ready"));
    const before = http.count(/\/invoices\/2026\/11$/);
    await act(async () => { await result.current.pay.markPaid({ year: 2026, month: 11, paidDate: "2026-11-30", accountId: 7 }); });
    await waitFor(() => expect(http.count(/\/invoices\/2026\/11$/)).toBe(before + 1));
    await waitFor(() => expect(result.current.invoice.data?.status).toBe("paid"));
  });

  it("Desfazer de pagar que FALHA (500): aviso 'Não foi possível salvar' sem Desfazer e nenhuma recarga", async () => {
    const reload = vi.fn();
    let n = 0;
    const { result } = setup([
      { method: "PATCH", match: /\/mark-paid$/, reply: () => ok(paidBody) },
      { method: "PATCH", match: /\/unmark-paid$/, reply: () => { n += 1; return fail(500); } },
    ], [reload]);
    await act(async () => { await result.current.pay.markPaid({ year: 2026, month: 11, paidDate: "2026-11-30", accountId: 7 }); });
    reload.mockClear();
    await act(async () => { await result.current.notices.undo(); });
    expect(n).toBe(1);
    expect(result.current.notices.notice).toMatchObject({ text: "Não foi possível salvar", undo: null });
    expect(reload).not.toHaveBeenCalled();
  });
  it("dois cliques em Desfazer no mesmo tique mandam um só unmark-paid", async () => {
    const { result } = setup([
      { method: "PATCH", match: /\/mark-paid$/, reply: () => ok(paidBody) },
      { method: "PATCH", match: /\/unmark-paid$/, reply: () => ok({ ...paidBody, status: "open" }) },
    ]);
    await act(async () => { await result.current.pay.markPaid({ year: 2026, month: 11, paidDate: "2026-11-30", accountId: 7 }); });
    await act(async () => { await Promise.all([result.current.notices.undo(), result.current.notices.undo()]); });
    expect(http.count(/unmark-paid$/)).toBe(1);
  });
  // Seed: monta a fatura (enche a memória), desmonta. Depois da escrita, remontar tem que ser "loading", não a memória velha.
  const seedInvoiceMemory = async () => {
    const seed = renderHook(() => useCardInvoice({ today: "2026-12-01", organizationId: "o1", card: principal, year: 2026, month: 10 }));
    await waitFor(() => expect(seed.result.current.status).toBe("ready"));
    seed.unmount();
  };
  const revisit = () => renderHook(() => useCardInvoice({ today: "2026-12-01", organizationId: "o1", card: principal, year: 2026, month: 10 })).result.current.status;
  const invoiceRoute = { method: "GET", match: /\/invoices\/2026\/10$/, reply: () => ok(invoiceWire({ month: "2026-10" })) };
  it("o Desfazer de pagar esquece a memória: revisitar não mostra o número de antes", async () => {
    const { result } = setup([invoiceRoute,
      { method: "PATCH", match: /\/mark-paid$/, reply: () => ok(paidBody) },
      { method: "PATCH", match: /\/unmark-paid$/, reply: () => ok({ ...paidBody, status: "open" }) },
    ]);
    await act(async () => { await result.current.pay.markPaid({ year: 2026, month: 11, paidDate: "2026-11-30", accountId: 7 }); });
    await seedInvoiceMemory();
    await act(async () => { await result.current.notices.undo(); });
    expect(revisit()).toBe("loading");
  });
  it("desfazer pagamento pelo menu esquece a memória", async () => {
    const { result } = setup([invoiceRoute, { method: "PATCH", match: /\/unmark-paid$/, reply: () => ok({ ...paidBody, status: "open" }) }]);
    await seedInvoiceMemory();
    await act(async () => { await result.current.pay.unmarkPaid({ year: 2026, month: 11 }); });
    expect(revisit()).toBe("loading");
  });

  it("recarrega só os blocos pedidos: a fatura passada em reload refaz o pedido, a outra não", async () => {
    let status = "open";
    http = installHttp([
      { match: /\/invoices\/2026\/11$/, reply: () => ok(invoiceWire({ month: "2026-11", status })) },
      { match: /\/invoices\/2026\/10$/, reply: () => ok(invoiceWire({ month: "2026-10" })) },
      { match: /\/mark-paid$/, reply: () => { status = "paid"; return ok(paidBody); } },
    ]);
    const { result } = renderHook(() => {
      const notices = useUndoNotice();
      const wanted = useCardInvoice({ organizationId: "o1", card: principal, year: 2026, month: 11, today: "2026-12-01" });
      const other = useCardInvoice({ organizationId: "o1", card: principal, year: 2026, month: 10, today: "2026-12-01" });
      const pay = useInvoicePayment({ organizationId: "o1", card: principal, notices, reload: [wanted.reload] });
      return { wanted, other, pay };
    });
    await waitFor(() => expect(result.current.other.status).toBe("ready"));
    await waitFor(() => expect(result.current.wanted.status).toBe("ready"));
    const [w, o] = [http.count(/\/invoices\/2026\/11$/), http.count(/\/invoices\/2026\/10$/)];
    await act(async () => { await result.current.pay.markPaid({ year: 2026, month: 11, paidDate: "2026-11-30", accountId: 7 }); });
    await waitFor(() => expect(http.count(/\/invoices\/2026\/11$/)).toBe(w + 1));
    expect(http.count(/\/invoices\/2026\/10$/)).toBe(o);
  });
  it("o aviso anterior sai na próxima ação (marcar paga e desfazer pagamento), antes da resposta", async () => {
    const gate = hold();
    const { result } = setup([{ match: /mark-paid$/, reply: () => gate.reply() }, { match: /unmark-paid$/, reply: () => gate.reply() }]);
    for (const act1 of [(r) => r.pay.markPaid({ year: 2026, month: 11, paidDate: "2026-11-30", accountId: 7 }), (r) => r.pay.unmarkPaid({ year: 2026, month: 11 })]) {
      act(() => result.current.notices.notify({ id: "velho", text: "Aviso dispensado", undo: null }));
      expect(result.current.notices.notice).not.toBeNull();
      let p;
      act(() => { p = act1(result.current); });
      expect(result.current.notices.notice).toBeNull();
      await act(async () => { gate.release(fail(500)); await p; });
    }
  });
  it("erro genérico de 'Desfazer pagamento': 'Não foi possível desfazer o pagamento. Tente novamente.'", async () => {
    const { result } = setup([{ match: /unmark-paid$/, reply: () => fail(500) }]);
    await act(async () => { await result.current.pay.unmarkPaid({ year: 2026, month: 11 }); });
    expect(result.current.pay.error).toBe("Não foi possível desfazer o pagamento. Tente novamente.");
  });
});
