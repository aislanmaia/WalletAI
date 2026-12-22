// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { hold, installHttp, invoiceWire, money, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { useCardHomeData } from "../useCardHomeData.js";
import { TODAY, loja, massRoutes, principal, travel } from "./homeMass.js";

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY); });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

const run = (props = {}) => renderHook((p) => useCardHomeData({ organizationId: "org-1", today: "2026-11-27", urlCard: null, ...p }), { initialProps: props });

describe("useCardHomeData (agregador da tela inicial)", () => {
  it("gabarito: R$ 3.119,19 até 07/12 em 3 faturas; comprometido R$ 5.855,92 até jul/27", async () => {
    http = installHttp(massRoutes());
    const { result } = run();
    await waitFor(() => expect(result.current.payState).toBe("ready"));
    expect(result.current.payable.totalText).toBe("R$ 3.119,19");
    expect(result.current.payable.label).toBe("A pagar até 07/12 · 3 faturas");
    expect(result.current.committed.text).toBe("R$ 5.855,92 até jul/27");
    expect(result.current.next).toMatchObject({ status: "ok", date: "02/12", cardName: "Travel", amountCents: 116518, amount: { amount: "1165.18", currency: "BRL" } });
  });

  it("a carteira nasce com o cartão mais urgente na frente (vencida primeiro) e respeita ?card=", async () => {
    http = installHttp(massRoutes());
    const a = run();
    await waitFor(() => expect(a.result.current.ordered.length).toBe(3));
    expect(a.result.current.ordered[0].card.id).toBe(loja.id);
    a.unmount();
    clearRequestMemory();
    const b = run({ urlCard: "p1" });
    await waitFor(() => expect(b.result.current.ordered.length).toBe(3));
    expect(b.result.current.ordered[0].card.id).toBe(principal.id);
  });

  it("a home que não carregou: nenhum total (nunca soma parcial) e a lista em erro", async () => {
    http = installHttp([{ match: /\/credit-cards\/home$/, reply: () => ({ status: 500, data: {} }) }, ...massRoutes({})]);
    const { result } = run();
    await waitFor(() => expect(result.current.cardsRes.status).toBe("error"));
    expect(result.current.payable).toBeNull();
    expect(result.current.walletRes.entries).toEqual([]);
  });

  it("nenhum cartão ativo: pronto e vazio, sem 'A pagar'", async () => {
    http = installHttp(massRoutes({ cards: ok([]) }));
    const { result } = run();
    await waitFor(() => expect(result.current.cardsRes.status).toBe("ready"));
    expect(result.current.active).toEqual([]);
    expect(result.current.payable).toBeNull();
  });

  it("resposta de outra organização que chega depois da troca é descartada", async () => {
    const slow = hold();
    http = installHttp([{ match: /\/credit-cards$/, reply: (c) => (c.params.organization_id === "org-1" ? slow.reply() : ok([loja])) }, ...massRoutes()]);
    const { result, rerender } = run();
    rerender({ organizationId: "org-2" });
    await waitFor(() => expect(result.current.active.map((c) => c.id)).toEqual([loja.id]));
    slow.release(ok([principal, loja]));
    await new Promise((r) => setTimeout(r, 50));
    expect(result.current.active.map((c) => c.id)).toEqual([loja.id]);
  });

  it("duas organizações com o MESMO id de cartão: a fotografia de uma nunca serve à outra, nem enquanto a nova carrega", async () => {
    const late = hold();
    http = installHttp([
      { match: /\/credit-cards$/, reply: () => ok([principal]) },
      { match: /\/credit-cards\/overdue-invoices$/, reply: () => ok({ count: 0, total_amount: null, by_currency: [], oldest_due_date: null, items: [] }) },
      { match: /\/credit-cards\/1\/invoices\/current$/, reply: (c) => (c.params.organization_id === "org-1" ? ok(invoiceWire({ month: "2026-11", total_amount: money(1638.25) })) : late.reply()) },
      ...massRoutes(),
    ]);
    const { result, rerender } = run();
    await waitFor(() => expect(result.current.payable?.totalText).toBe("R$ 1.638,25"));
    rerender({ organizationId: "org-2" });
    await new Promise((r) => setTimeout(r, 30));
    // A home da org-2 ainda não chegou (a fatura dela está segurada): nada da org-1 pode aparecer no lugar.
    expect(result.current.cardsRes.status).toBe("loading");
    expect(result.current.active).toEqual([]);
    expect(result.current.payState).toBe("loading");
    expect(result.current.payable).toBeNull();
    late.release(ok(invoiceWire({ month: "2026-11", total_amount: money(100) })));
    await waitFor(() => expect(result.current.payable?.totalText).toBe("R$ 100,00"));
  });

  it("cartão sem fatura aberta (nenhuma compra no ciclo): a fechada do mês anterior continua em 'A pagar' (a atual vem null)", async () => {
    // Hoje = 02/12: o Travel fecha dia 25, a aberta (dezembro) está vazia e a de novembro, fechada, vence hoje.
    vi.setSystemTime(new Date(2026, 11, 2, 10, 0, 0));
    http = installHttp(massRoutes({
      cards: ok([travel]), overdue: ok({ count: 0, total_amount: null, by_currency: [], oldest_due_date: null, items: [] }),
      cur3: ok(null),
      inv3: ok(invoiceWire({ month: "2026-11", status: "closed", closing_date: "2026-11-25", due_date: "2026-12-02", total_amount: money(1165.18) })),
    }));
    const { result } = run({ today: "2026-12-02" });
    await waitFor(() => expect(result.current.payState).toBe("ready"));
    expect(result.current.payable.totalText).toBe("R$ 1.165,18");
    expect(result.current.payable.label).toBe("A pagar até 02/12 · 1 fatura");
    expect(result.current.ordered[0].focus).toMatchObject({ year: 2026, month: 11 });
  });

  it("hoje = dia do fechamento e a atual vem null: a fatura que fechou hoje (mês do fechamento) continua em 'A pagar'", async () => {
    vi.setSystemTime(new Date(2026, 10, 25, 10, 0, 0)); // Travel fecha dia 25
    http = installHttp(massRoutes({
      cards: ok([travel]), overdue: ok({ count: 0, total_amount: null, by_currency: [], oldest_due_date: null, items: [] }),
      cur3: ok(null),
      inv3: ok(invoiceWire({ month: "2026-11", status: "closed", closing_date: "2026-11-25", due_date: "2026-12-02", total_amount: money(1165.18) })),
    }));
    const { result } = run({ today: "2026-11-25" });
    await waitFor(() => expect(result.current.payState).toBe("ready"));
    expect(http.served.some((c) => /\/credit-cards\/3\/invoices\/2026\/11$/.test(c.path))).toBe(true); // a home leu novembro, não outubro
    expect(result.current.payable.totalText).toBe("R$ 1.165,18");
  });
});

describe("useCardHomeData: um pedido só", () => {
  it("a lista, as vencidas, as faturas e os compromissos de todos os cartões saem num pedido (a home); nada é pedido em separado", async () => {
    http = installHttp(massRoutes());
    const { result } = run();
    await waitFor(() => expect(result.current.payState).toBe("ready"));
    await waitFor(() => expect(result.current.alertsRes.status).toBe("ready"));
    expect(result.current.active.length).toBeGreaterThan(1);
    expect(http.calls.map((c) => c.path)).toEqual(["/credit-cards/home"]);
    expect(http.calls[0].params).toEqual({ organization_id: "org-1" });
  });

  it("vencidas que o servidor não leu: todos os cartões ficam sem total (nunca 'nenhuma vencida') e o aviso diz que é parcial", async () => {
    http = installHttp(massRoutes({ overdue: { status: 500, data: {} } }));
    const { result } = run();
    await waitFor(() => expect(result.current.payState).toBe("error"));
    expect(result.current.cardsRes.status).toBe("ready");
    expect(result.current.failedNames).toEqual(["Principal", "Loja", "Travel"]);
    await waitFor(() => expect(result.current.alertsRes.status).toBe("ready"));
    expect(result.current.alertsRes.partial).toBe(true);
    expect(result.current.alertsRes.failedSources).toContain("overdue");
  });
});
