// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { clearRequestMemory, forgetOrganization } from "../requestKey.js";
import { installHttp, ok, fail, hold, money, card, invoiceWire } from "./httpDouble.js";

import { useInvoiceHistory } from "../useInvoiceHistory.js";

// Sem aviso em contrário o cartão não tem fatura aberta hoje (`invoices/current` responde 200 null); quem testa a atual põe a rota antes.
const install = (routes) => installHttp([...routes, { match: /\/invoices\/current$/, reply: () => ok(null) }]);
let http;
beforeEach(() => clearRequestMemory());
afterEach(() => http?.uninstall());
const principal = card({ closing_day: 25, due_day: 2 });
const row = (month, o = {}) => ({ year: 2026, month, month_name: "x", total_amount: money(100 + month), status: "paid", due_date: `2026-${month + 1}-07`, is_overdue: false, items_count: 3, invoice_id: 70 + month, ...o });
const history = (rows) => ({ card_id: 1, card_name: "Principal", monthly_data: rows });

describe("useInvoiceHistory", () => {
  it("só as faturas que existem entram (mês sem fatura não vira linha nem R$ 0,00)", async () => {
    http = install([{ match: /\/invoices\/history$/, reply: () => ok(history([row(9), row(10, { invoice_id: null, total_amount: null }), row(11, { status: "open" })])) }]);
    const { result } = renderHook(() => useInvoiceHistory({ organizationId: "o1", card: principal, months: 6, today: "2026-11-20" }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.invoices.map((i) => [i.month, i.totalCents, i.status])).toEqual([[9, 10900, "paid"], [11, 11100, "open"]]);
    expect(result.current.rows).toHaveLength(3);
  });
  it("a aberta do mês seguinte (fora do histórico) entra em `invoices`, depois das do histórico; `rows` fica só com o histórico", async () => {
    const jan = invoiceWire({ invoice_id: 301, month: "2027-01", closing_date: "2027-01-01", due_date: "2027-01-20", total_amount: money(1234.56), items_count: 4 });
    http = install([{ match: /\/invoices\/history$/, reply: () => ok(history([row(11), row(12, { status: "closed" })])) }, { match: /\/invoices\/current$/, reply: () => ok(jan) }]);
    const { result } = renderHook(() => useInvoiceHistory({ organizationId: "o-cur", card: principal, today: "2026-12-15" }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.invoices.map((i) => [i.year, i.month, i.status, i.totalCents, i.invoiceId])).toEqual([[2026, 11, "paid", 11100, 81], [2026, 12, "closed", 11200, 82], [2027, 1, "open", 123456, 301]]);
    expect(result.current.invoices[2].recurringChargesCents).toBeNull();
    expect(result.current.rows).toHaveLength(2);
    expect(http.calls.find((c) => /current$/.test(c.path)).params).toMatchObject({ organization_id: "o-cur", empty_as_null: true });
  });
  it("a atual já está no histórico (fechamento no fim do mês): não duplica; sem atual (200 null): só o histórico; withCurrent:false nem pede", async () => {
    const nov = invoiceWire({ invoice_id: 91, month: "2026-11", total_amount: money(999) });
    http = install([{ match: /\/invoices\/history$/, reply: () => ok(history([row(11, { status: "open" })])) }, { match: /credit-cards\/1\/invoices\/current$/, reply: () => ok(nov) }, { match: /credit-cards\/2\/invoices\/current$/, reply: () => ok(null) }]);
    const dup = renderHook(() => useInvoiceHistory({ organizationId: "o-d", card: principal, today: "2026-11-20" }));
    const none = renderHook(() => useInvoiceHistory({ organizationId: "o-d", card: card({ id: 2 }), today: "2026-11-20" }));
    const skip = renderHook(() => useInvoiceHistory({ organizationId: "o-d", card: card({ id: 3 }), withCurrent: false, today: "2026-11-20" }));
    await waitFor(() => expect([dup, none, skip].every((h) => h.result.current.status === "ready")).toBe(true));
    expect(dup.result.current.invoices.map((i) => [i.month, i.totalCents])).toEqual([[11, 11100]]);
    expect(none.result.current.invoices).toHaveLength(1);
    expect(http.calls.filter((c) => /credit-cards\/3\/invoices\/current$/.test(c.path))).toHaveLength(0);
  });
  it("a leitura da atual falhou: error (nunca a lista sem a aberta) e o retry refaz os dois", async () => {
    let bad = true;
    http = install([{ match: /\/invoices\/history$/, reply: () => ok(history([row(11)])) }, { match: /\/invoices\/current$/, reply: () => (bad ? fail(500) : ok(null)) }]);
    const { result } = renderHook(() => useInvoiceHistory({ today: "2026-12-01", organizationId: "o-f", card: principal }));
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.invoices).toEqual([]);
    bad = false;
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.invoices).toHaveLength(1);
  });
  it("months nunca passa de 24 e as opções vão no pedido", async () => {
    http = install([{ match: /\/invoices\/history$/, reply: () => ok(history([row(9)])) }]);
    const { result } = renderHook(() => useInvoiceHistory({ today: "2026-12-01", organizationId: "o1", card: principal, months: 40, includeCommitments: true, includeCategorySeries: true }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(http.calls[0].params).toMatchObject({ months: 24, include_commitments: true, include_category_series: true });
  });
  it("recurring_charges_amount: valor quando vem, null quando não vem (nunca 0); BE-7 opcionais ficam undefined", async () => {
    http = install([{ match: /\/invoices\/history$/, reply: () => ok(history([row(9, { recurring_charges_amount: money(59.9) }), row(10)])) }]);
    const { result } = renderHook(() => useInvoiceHistory({ today: "2026-12-01", organizationId: "o2", card: principal, includeCommitments: true }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.invoices.map((i) => i.recurringChargesCents)).toEqual([5990, null]);
    expect(result.current.invoices[0].reconciled).toBeUndefined();
    expect(result.current.invoices[0].paidAccountId).toBeUndefined();
  });
  it("histórico vazio é ready+isEmpty; erro é error (não vazio)", async () => {
    http = install([{ match: /\/invoices\/history$/, reply: (c) => (c.params.organization_id === "o-ok" ? ok(history([])) : fail(500)) }]);
    const empty = renderHook(() => useInvoiceHistory({ today: "2026-12-01", organizationId: "o-ok", card: principal }));
    const broken = renderHook(() => useInvoiceHistory({ today: "2026-12-01", organizationId: "o-bad", card: principal }));
    await waitFor(() => expect(empty.result.current.status).toBe("ready"));
    await waitFor(() => expect(broken.result.current.status).toBe("error"));
    expect(empty.result.current.isEmpty).toBe(true);
    expect(broken.result.current.isEmpty).toBe(false);
  });
  it("troca de cartão com a resposta anterior segurada: a velha nunca chega", async () => {
    const slow = hold();
    http = install([
      { match: /credit-cards\/1\/invoices\/history$/, reply: () => slow.reply() },
      { match: /credit-cards\/2\/invoices\/history$/, reply: () => ok(history([row(11, { total_amount: money(222) })])) },
    ]);
    const { result, rerender } = renderHook(({ c }) => useInvoiceHistory({ today: "2026-12-01", organizationId: "o-s", card: c }), { initialProps: { c: card({ id: 1 }) } });
    rerender({ c: card({ id: 2 }) });
    await waitFor(() => expect(result.current.invoices[0]?.totalCents).toBe(22200));
    await act(async () => slow.release(ok(history([row(11, { total_amount: money(111) })]))));
    expect(result.current.invoices[0].totalCents).toBe(22200);
  });
  it("retry refaz só a leitura das faturas (histórico + atual), nada além", async () => {
    let bad = true;
    http = install([{ match: /\/invoices\/history$/, reply: () => (bad ? fail(500) : ok(history([row(9)]))) }]);
    const { result } = renderHook(() => useInvoiceHistory({ today: "2026-12-01", organizationId: "o-rt", card: principal }));
    await waitFor(() => expect(result.current.status).toBe("error"));
    bad = false;
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(http.calls.map((c) => c.path.split("/invoices/")[1]).sort()).toEqual(["current", "current", "history", "history"]);
  });

  it("troca de organização: a memória da outra não vale, e forgetOrganization alcança a chave", async () => {
    const slow = hold();
    http = install([{ match: /\/invoices\/history$/, reply: (c) => (c.params.organization_id === "o-1" ? ok(history([row(9)])) : slow.reply()) }]);
    const one = renderHook(() => useInvoiceHistory({ today: "2026-12-01", organizationId: "o-1", card: principal }));
    await waitFor(() => expect(one.result.current.status).toBe("ready"));
    const two = renderHook(() => useInvoiceHistory({ today: "2026-12-01", organizationId: "o-2", card: principal }));
    expect(two.result.current).toMatchObject({ status: "loading", data: null });
    one.unmount(); two.unmount();
    forgetOrganization("o-1");
    const again = renderHook(() => useInvoiceHistory({ today: "2026-12-01", organizationId: "o-1", card: principal }));
    expect(again.result.current).toMatchObject({ status: "loading", data: null });
  });

  it("fecha dia 25, vence dia 2 (servidor diz 07/12), hoje 27/11: o backend grava 'open', o FE mostra 'closed' (entre fechamento e vencimento)", async () => {
    http = install([{ match: /\/invoices\/history$/, reply: () => ok(history([row(11, { status: "open", due_date: "2026-12-07" })])) }]);
    const { result } = renderHook(() => useInvoiceHistory({ organizationId: "o-cl", card: principal, today: "2026-11-27" }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.invoices[0]).toMatchObject({ status: "closed", closingDate: "2026-11-25", dueDate: "2026-12-07" });
    // o vencimento do servidor vence sobre o do ciclo atual (que daria 02/12); o fechamento sai do ciclo
    expect(result.current.invoices[0].dueDate).toBe("2026-12-07");
  });
  it("antes do fechamento (hoje 20/11) a mesma fatura segue aberta; vencida vem do is_overdue", async () => {
    http = install([{ match: /\/invoices\/history$/, reply: () => ok(history([row(11, { status: "open" }), row(10, { status: "open", is_overdue: true })])) }]);
    const { result } = renderHook(() => useInvoiceHistory({ organizationId: "o-cl2", card: principal, today: "2026-11-20" }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.invoices.map((i) => [i.month, i.status, i.isOverdue])).toEqual([[11, "open", false], [10, "closed", true]]);
  });

  it("o ciclo do cartão muda (fecha dia 20): o fechamento derivado acompanha, sem novo pedido", async () => {
    http = install([{ match: /\/invoices\/history$/, reply: () => ok(history([row(11, { status: "open", due_date: "2026-12-07" })])) }]);
    const { result, rerender } = renderHook(({ c }) => useInvoiceHistory({ organizationId: "o-cy", card: c, today: "2026-11-22" }), { initialProps: { c: principal } });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.invoices[0]).toMatchObject({ closingDate: "2026-11-25", status: "open" });
    rerender({ c: { ...principal, closing_day: 20 } });
    expect(result.current.invoices[0]).toMatchObject({ closingDate: "2026-11-20", status: "closed" });
    expect(http.count(/\/invoices\/history$/)).toBe(1);
  });

  it("reconciled e paid_account_id (BE-7) por linha; ausentes ficam undefined", async () => {
    http = install([{ match: /\/invoices\/history$/, reply: () => ok(history([row(10, { reconciled: true, paid_account_id: "acc-9" }), row(9)])) }]);
    const { result } = renderHook(() => useInvoiceHistory({ organizationId: "o-be7", card: principal, today: "2026-12-01" }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    const [a, b] = result.current.invoices;
    expect(a).toMatchObject({ reconciled: true, paidAccountId: "acc-9" });
    expect(b.reconciled).toBeUndefined();
    expect(b.paidAccountId).toBeUndefined();
  });
});
