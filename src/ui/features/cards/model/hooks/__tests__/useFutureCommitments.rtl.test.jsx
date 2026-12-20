// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { clearRequestMemory, forgetOrganization } from "../requestKey.js";
import { installHttp, ok, fail, hold, money, card, invoiceWire } from "./httpDouble.js";

import futuros from "../../../../../../api/__fixtures__/card_future_commitments.example.json";
import { fetchFutureCommitments, useFutureCommitments } from "../useFutureCommitments.js";

let http;
beforeEach(() => clearRequestMemory());
afterEach(() => http?.uninstall());
const principal = card();

describe("useFutureCommitments", () => {
  it("entrega by_invoice, a 'já prevista' (dez/26 = R$ 1.201,17) e o saldo restante", async () => {
    http = installHttp([{ match: /\/future-commitments$/, reply: () => ok(structuredClone(futuros)) }]);
    const { result } = renderHook(() => useFutureCommitments({ organizationId: "o1", card: principal }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.byInvoice).toHaveLength(4);
    expect(result.current.forecast).toMatchObject({ invoice: { year: 2026, month: 12 }, totalCents: 120117 });
    expect(result.current.remainingBalance.complete).toBe(true);
  });
  it("pede sempre a mesma forma: 24 meses, com inventário e saldo restante", async () => {
    http = installHttp([{ match: /\/future-commitments$/, reply: () => ok(structuredClone(futuros)) }]);
    const { result } = renderHook(() => useFutureCommitments({ organizationId: "o1", card: principal }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(http.calls[0].params).toMatchObject({ months: 24, include_inventory: true, include_remaining: true });
  });
  it("dois blocos da tela e os avisos pedindo o mesmo cartão ao mesmo tempo = um pedido só ao servidor", async () => {
    const gate = hold();
    http = installHttp([{ match: /\/future-commitments$/, reply: gate.reply }]);
    const a = renderHook(() => useFutureCommitments({ organizationId: "o1", card: principal }));
    const b = renderHook(() => useFutureCommitments({ organizationId: "o1", card: principal }));
    const fromAlerts = fetchFutureCommitments("o1", principal.id);
    await act(async () => { gate.release(ok(structuredClone(futuros))); });
    await waitFor(() => expect(a.result.current.status).toBe("ready"));
    await waitFor(() => expect(b.result.current.status).toBe("ready"));
    expect((await fromAlerts).by_invoice).toHaveLength(4);
    expect(http.count(/\/future-commitments$/)).toBe(1);
  });
  it("a resposta que os avisos buscaram fica para a tela abrir sem pedir de novo", async () => {
    http = installHttp([{ match: /\/future-commitments$/, reply: () => ok(structuredClone(futuros)) }]);
    await fetchFutureCommitments("o1", principal.id);
    const { result } = renderHook(() => useFutureCommitments({ organizationId: "o1", card: principal }));
    expect(result.current.status).toBe("ready");
    expect(result.current.byInvoice).toHaveLength(4);
  });
  it("pedido em voo de antes de uma mutação não serve a quem pede depois dela", async () => {
    const first = hold();
    let n = 0;
    http = installHttp([{ match: /\/future-commitments$/, reply: () => (++n === 1 ? first.reply() : ok({ ...structuredClone(futuros), by_invoice: [] })) }]);
    const before = fetchFutureCommitments("o1", principal.id);
    forgetOrganization("o1");
    const after = await fetchFutureCommitments("o1", principal.id);
    expect(after.by_invoice).toEqual([]);
    expect(http.count(/\/future-commitments$/)).toBe(2);
    first.release(ok(structuredClone(futuros)));
    await before;
    const { result } = renderHook(() => useFutureCommitments({ organizationId: "o1", card: principal }));
    expect(result.current.byInvoice).toEqual([]);
  });
  it("by_invoice ausente = desconhecido (null), [] = vazio; sem by_invoice não há 'já prevista'", async () => {
    const { by_invoice, ...old } = structuredClone(futuros);
    http = installHttp([{ match: /\/future-commitments$/, reply: (c) => ok(c.params.organization_id === "o-old" ? old : { ...old, by_invoice: [] }) }]);
    const a = renderHook(() => useFutureCommitments({ organizationId: "o-old", card: principal }));
    const b = renderHook(() => useFutureCommitments({ organizationId: "o-vazio", card: principal }));
    await waitFor(() => expect(a.result.current.status).toBe("ready"));
    await waitFor(() => expect(b.result.current.status).toBe("ready"));
    expect(a.result.current.byInvoice).toBeNull();
    expect(a.result.current.forecast).toBeNull();
    expect(b.result.current.byInvoice).toEqual([]);
  });
  it("erro é error; sem entrada depois da aberta a 'já prevista' é null (o bloco some)", async () => {
    http = installHttp([{ match: /\/future-commitments$/, reply: (c) => (c.params.organization_id === "o-bad" ? fail(500) : ok({ ...structuredClone(futuros), by_invoice: structuredClone(futuros).by_invoice.slice(0, 1) })) }]);
    const bad = renderHook(() => useFutureCommitments({ organizationId: "o-bad", card: principal }));
    const single = renderHook(() => useFutureCommitments({ organizationId: "o-one", card: principal }));
    await waitFor(() => expect(bad.result.current.status).toBe("error"));
    await waitFor(() => expect(single.result.current.status).toBe("ready"));
    expect(bad.result.current.byInvoice).toBeNull();
    expect(single.result.current.forecast).toBeNull();
  });
  it("troca de cartão com a resposta anterior segurada: a velha nunca chega", async () => {
    const slow = hold();
    http = installHttp([
      { match: /credit-cards\/1\/future-commitments$/, reply: () => slow.reply() },
      { match: /credit-cards\/2\/future-commitments$/, reply: () => ok({ ...structuredClone(futuros), by_invoice: [] }) },
    ]);
    const { result, rerender } = renderHook(({ c }) => useFutureCommitments({ organizationId: "o-s", card: c }), { initialProps: { c: card({ id: 1 }) } });
    rerender({ c: card({ id: 2 }) });
    await waitFor(() => expect(result.current.byInvoice).toEqual([]));
    await act(async () => slow.release(ok(structuredClone(futuros))));
    expect(result.current.byInvoice).toEqual([]);
  });
  it("retry refaz só este pedido", async () => {
    let bad = true;
    http = installHttp([{ match: /\/future-commitments$/, reply: () => (bad ? fail(500) : ok(structuredClone(futuros))) }]);
    const { result } = renderHook(() => useFutureCommitments({ organizationId: "o-rt", card: principal }));
    await waitFor(() => expect(result.current.status).toBe("error"));
    bad = false;
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(http.calls).toHaveLength(2);
  });

  it("troca de organização: a memória da outra não vale, e forgetOrganization alcança a chave", async () => {
    const slow = hold();
    http = installHttp([{ match: /\/future-commitments$/, reply: (c) => (c.params.organization_id === "o-1" ? ok(structuredClone(futuros)) : slow.reply()) }]);
    const one = renderHook(() => useFutureCommitments({ organizationId: "o-1", card: principal }));
    await waitFor(() => expect(one.result.current.status).toBe("ready"));
    const two = renderHook(() => useFutureCommitments({ organizationId: "o-2", card: principal }));
    expect(two.result.current).toMatchObject({ status: "loading", data: null });
    one.unmount(); two.unmount();
    forgetOrganization("o-1");
    const again = renderHook(() => useFutureCommitments({ organizationId: "o-1", card: principal }));
    expect(again.result.current).toMatchObject({ status: "loading", data: null });
  });
});
