// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { clearRequestMemory } from "../requestKey.js";
import { installHttp, ok, fail, hold, money, card, invoiceWire } from "./httpDouble.js";

import { useUndoNotice } from "../useUndoNotice.js";
import { useMoveInstallment } from "../useMoveInstallment.js";
import { useCardInvoice } from "../useCardInvoice.js";
import { useAccountsForPayment } from "../useAccountsForPayment.js";

let http;
beforeEach(() => clearRequestMemory());
afterEach(() => http?.uninstall());
const principal = card({ id: 1 });
const setup = (routes, reload = []) => {
  http = installHttp(routes);
  return renderHook(() => { const notices = useUndoNotice(); const m = useMoveInstallment({ organizationId: "o1", card: principal, notices, reload }); return { notices, m }; });
};
const base = { transactionId: 55, n: 3, purchase: "Notebook", origin: { year: 2026, month: 11 }, target: { year: 2026, month: 12 } };
const movedOk = { status: 200, data: { moved: 1 } };

describe("useMoveInstallment (BE-6)", () => {
  it("move com scope following, avisa e Desfazer volta para a origem com o MESMO scope", async () => {
    const reload = vi.fn();
    const { result } = setup([{ method: "PATCH", match: /move-invoice$/, reply: () => movedOk }], [reload]);
    await act(async () => { await result.current.m.move({ ...base, scope: "following", count: 4 }); });
    expect(http.calls[0].path).toBe("/credit-cards/1/installments/55/move-invoice");
    expect(http.calls[0].data).toEqual({ target_year: 2026, target_month: 12, scope: "following" });
    expect(result.current.notices.notice.text).toBe("4 parcelas movidas para dezembro");
    await act(async () => { await result.current.notices.undo(); });
    expect(http.calls[1].data).toEqual({ target_year: 2026, target_month: 11, scope: "following" });
    expect(reload).toHaveBeenCalledTimes(2);
  });
  it("uma parcela: texto 'Parcela 3 do Notebook movida para dezembro' e scope single por padrão", async () => {
    const { result } = setup([{ match: /move-invoice$/, reply: () => movedOk }]);
    await act(async () => { await result.current.m.move(base); });
    expect(result.current.notices.notice.text).toBe("Parcela 3 do Notebook movida para dezembro");
    expect(http.calls[0].data.scope).toBe("single");
  });
  it("destino igual à origem não faz pedido", async () => {
    const { result } = setup([{ match: /move-invoice$/, reply: () => movedOk }]);
    await act(async () => { await result.current.m.move({ ...base, target: base.origin }); });
    expect(http.calls).toHaveLength(0);
  });
  it("erro: 'Não foi possível mover a parcela.', sem aviso e sem recarregar", async () => {
    const reload = vi.fn();
    const { result } = setup([{ match: /move-invoice$/, reply: () => fail(500) }], [reload]);
    await act(async () => { await result.current.m.move(base); });
    expect(result.current.m.error).toBe("Não foi possível mover a parcela.");
    expect(result.current.notices.notice).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });
  it("nova mutação tira o aviso anterior", async () => {
    const { result } = setup([{ match: /move-invoice$/, reply: () => movedOk }]);
    await act(async () => { await result.current.m.move(base); });
    const gate = hold();
    http.uninstall();
    http = installHttp([{ match: /move-invoice$/, reply: () => gate.reply() }]);
    let p;
    act(() => { p = result.current.m.move({ ...base, transactionId: 56 }); });
    expect(result.current.notices.notice).toBeNull();
    await act(async () => { gate.release(movedOk); await p; });
    expect(result.current.notices.notice.id).toContain("56");
  });

  it("Desfazer de mover que FALHA (500): aviso 'Não foi possível salvar' sem Desfazer e nenhuma recarga", async () => {
    const reload = vi.fn();
    let calls = 0;
    const { result } = setup([{ match: /move-invoice$/, reply: () => (++calls === 1 ? movedOk : fail(500)) }], [reload]);
    await act(async () => { await result.current.m.move(base); });
    reload.mockClear();
    await act(async () => { await result.current.notices.undo(); });
    expect(calls).toBe(2);
    expect(result.current.notices.notice).toMatchObject({ text: "Não foi possível salvar", undo: null });
    expect(reload).not.toHaveBeenCalled();
  });
  it("dois cliques em Desfazer no mesmo tique movem de volta uma só vez", async () => {
    const { result } = setup([{ match: /move-invoice$/, reply: () => movedOk }]);
    await act(async () => { await result.current.m.move(base); });
    await act(async () => { await Promise.all([result.current.notices.undo(), result.current.notices.undo()]); });
    expect(http.count(/move-invoice$/)).toBe(2);
  });
  const seed = async () => {
    const s = renderHook(() => useCardInvoice({ today: "2026-12-01", organizationId: "o1", card: principal, year: 2026, month: 10 }));
    await waitFor(() => expect(s.result.current.status).toBe("ready"));
    s.unmount();
  };
  const revisit = () => renderHook(() => useCardInvoice({ today: "2026-12-01", organizationId: "o1", card: principal, year: 2026, month: 10 })).result.current.status;
  const routes = [{ method: "GET", match: /\/invoices\/2026\/10$/, reply: () => ok(invoiceWire({ month: "2026-10" })) }, { method: "PATCH", match: /move-invoice$/, reply: () => movedOk }];
  it("mover esquece a memória: revisitar não mostra o número de antes", async () => {
    const { result } = setup(routes);
    await seed();
    await act(async () => { await result.current.m.move(base); });
    expect(revisit()).toBe("loading");
  });
  it("o Desfazer de mover esquece a memória", async () => {
    const { result } = setup(routes);
    await act(async () => { await result.current.m.move(base); });
    await seed();
    await act(async () => { await result.current.notices.undo(); });
    expect(revisit()).toBe("loading");
  });

  it("o 409 de fatura paga saiu: qualquer falha é a mensagem genérica e a tela não muda", async () => {
    const reload = vi.fn();
    const { result } = setup([{ match: /move-invoice$/, reply: () => ({ status: 409, data: { detail: { error: "PAID_INVOICE_IMMUTABLE", message: "Reabra a fatura paga..." } } }) }], [reload]);
    await act(async () => { await result.current.m.move({ ...base, targetPaid: true }); });
    expect(result.current.m.error).toBe("Não foi possível mover a parcela.");
    expect(result.current.notices.notice).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });
  describe("fatura paga (BE-7, N36a): a recarga inclui o saldo da conta que pagou", () => {
    const accountsRoute = { method: "GET", match: /^\/accounts$/, reply: () => ok([{ id: "acc-1", name: "Conta", currency: "BRL", is_active: true, initial_date: "2026-01-01" }]) };
    const mount = async () => {
      http = installHttp([accountsRoute, { method: "PATCH", match: /move-invoice$/, reply: () => movedOk }]);
      return renderHook(() => {
        const notices = useUndoNotice();
        const accounts = useAccountsForPayment({ organizationId: "o1", card: principal, paidDate: "2026-11-10" });
        const m = useMoveInstallment({ organizationId: "o1", card: principal, notices, reload: [], reloadAccounts: [accounts.reload] });
        return { notices, accounts, m };
      });
    };
    it.each([["destino pago", { targetPaid: true }], ["origem paga", { originPaid: true }]])("%s: mover e Desfazer recarregam as contas", async (_n, flags) => {
      const { result } = await mount();
      await waitFor(() => expect(result.current.accounts.status).toBe("ready"));
      const before = http.count(/^\/accounts$/);
      await act(async () => { await result.current.m.move({ ...base, ...flags }); });
      await waitFor(() => expect(http.count(/^\/accounts$/)).toBe(before + 1));
      await act(async () => { await result.current.notices.undo(); });
      await waitFor(() => expect(http.count(/^\/accounts$/)).toBe(before + 2));
    });
    it("sem fatura paga nas pontas: as contas não são recarregadas", async () => {
      const { result } = await mount();
      await waitFor(() => expect(result.current.accounts.status).toBe("ready"));
      const before = http.count(/^\/accounts$/);
      await act(async () => { await result.current.m.move(base); });
      await act(async () => { await result.current.notices.undo(); });
      expect(http.count(/^\/accounts$/)).toBe(before);
    });
  });
});

describe("moveMany: lote com um aviso só (A2)", () => {
  const items = [
    { transactionId: 55, n: 3, purchase: "Notebook", origin: { year: 2026, month: 11 } },
    { transactionId: 56, n: 4, purchase: "Geladeira", origin: { year: 2026, month: 11 } },
    { transactionId: 57, n: 2, purchase: "Sofá", origin: { year: 2026, month: 10 } },
  ];
  const target = { year: 2026, month: 12 };
  const moves = (http) => http.calls.filter((c) => /move-invoice$/.test(c.path)).map((c) => [Number(c.path.match(/installments\/(\d+)/)[1]), c.data.target_month]);

  it("move todas, avisa UMA vez ('3 parcelas movidas para dezembro') e o Desfazer devolve todas em ordem inversa", async () => {
    const { result } = setup([{ method: "PATCH", match: /move-invoice$/, reply: () => movedOk }]);
    await act(async () => { const r = await result.current.m.moveMany({ items, target }); expect(r.ok).toBe(true); });
    expect(moves(http)).toEqual([[55, 12], [56, 12], [57, 12]]);
    expect(result.current.notices.notice.text).toBe("3 parcelas movidas para dezembro");
    await act(async () => { await result.current.notices.undo(); });
    expect(moves(http).slice(3)).toEqual([[57, 10], [56, 11], [55, 11]]);
    expect(result.current.notices.notice).toBeNull();
  });

  it("falha na 2ª: para, devolve 'Não foi possível mover a parcela.' e o Desfazer devolve só a 1ª", async () => {
    let n = 0;
    const { result } = setup([{ method: "PATCH", match: /move-invoice$/, reply: () => (++n === 2 ? { status: 500, data: {} } : movedOk) }]);
    let out;
    await act(async () => { out = await result.current.m.moveMany({ items, target }); });
    expect(out.ok).toBe(false);
    expect(out.message).toBe("Não foi possível mover a parcela.");
    expect(moves(http)).toEqual([[55, 12], [56, 12]]);
    expect(result.current.notices.notice.text).toBe("Parcela 3 do Notebook movida para dezembro");
    await act(async () => { await result.current.notices.undo(); });
    expect(moves(http).slice(2)).toEqual([[55, 11]]);
  });

  it("falha na 1ª: nada foi movido e não há aviso", async () => {
    const { result } = setup([{ method: "PATCH", match: /move-invoice$/, reply: () => ({ status: 500, data: {} }) }]);
    await act(async () => { await result.current.m.moveMany({ items, target }); });
    expect(result.current.notices.notice).toBeNull();
    expect(moves(http)).toHaveLength(1);
  });

  it("itens que já estão no destino ficam de fora; se sobra nenhum, não faz pedido", async () => {
    const { result } = setup([{ match: /move-invoice$/, reply: () => movedOk }]);
    await act(async () => { await result.current.m.moveMany({ items: [{ ...items[0], origin: target }], target }); });
    expect(http.calls).toHaveLength(0);
  });

  it("fatura paga em qualquer ponta recarrega as contas no mover e no Desfazer", async () => {
    const reloadAccounts = vi.fn();
    http = installHttp([{ method: "PATCH", match: /move-invoice$/, reply: () => movedOk }]);
    const { result } = renderHook(() => { const notices = useUndoNotice(); const m = useMoveInstallment({ organizationId: "o1", card: principal, notices, reloadAccounts: [reloadAccounts] }); return { notices, m }; });
    await act(async () => { await result.current.m.moveMany({ items, target, originPaid: true }); });
    await act(async () => { await result.current.notices.undo(); });
    expect(reloadAccounts).toHaveBeenCalledTimes(2);
  });

  it("Desfazer que falha no meio: as que já voltaram recarregam os blocos mesmo assim, e o aviso vira 'Não foi possível salvar'", async () => {
    const reload = vi.fn();
    let n = 0;
    http = installHttp([{ method: "PATCH", match: /move-invoice$/, reply: () => { n += 1; return n === 3 + 2 ? { status: 500, data: {} } : movedOk; } }]);
    const { result } = renderHook(() => { const notices = useUndoNotice(); const m = useMoveInstallment({ organizationId: "o1", card: principal, notices, reload: [reload] }); return { notices, m }; });
    await act(async () => { await result.current.m.moveMany({ items, target }); });
    expect(reload).toHaveBeenCalledTimes(1);
    await act(async () => { await result.current.notices.undo(); });
    expect(moves(http).slice(3)).toEqual([[57, 10], [56, 11]]);
    expect(reload).toHaveBeenCalledTimes(2);
    expect(result.current.notices.notice.text).toBe("Não foi possível salvar");
  });
});

