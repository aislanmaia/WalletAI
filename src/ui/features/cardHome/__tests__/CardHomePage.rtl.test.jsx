// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp, ok, fail, money, card, invoiceWire } from "../../cards/model/hooks/__tests__/httpDouble.js";
import futuros from "../../../../api/__fixtures__/card_future_commitments.example.json";
import { CardHomePage } from "../CardHomePage.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => {
  clearRequestMemory();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 27, 10, 0, 0));
});
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

const principal = card({ id: 1, public_id: "p1", description: "Principal", last4: "4821", color: "#7C3AED", closing_day: 30, due_day: 7 });
const loja = card({ id: 2, public_id: "p2", description: "Loja", last4: "7710", color: "#D97706", credit_limit: money(1000), used_limit: money(845.17), closing_day: 10, due_day: 17 });
const overdueBody = { count: 1, total_amount: { amount: "315.76", currency: "BRL" }, by_currency: [], oldest_due_date: "2026-11-17", items: [{ credit_card_id: 2, card_name: "Loja", invoice_id: 9, month: "2026-11", due_date: "2026-11-17", amount: { amount: "315.76", currency: "BRL" }, days_overdue: 10 }] };

const routes = (o = {}) => [
  { match: /\/credit-cards$/, reply: () => o.cards ?? ok([principal, loja]) },
  { match: /\/credit-cards\/overdue-invoices$/, reply: () => o.overdue ?? ok(overdueBody) },
  { match: /\/credit-cards\/1\/invoices\/current$/, reply: () => o.cur1 ?? ok(invoiceWire({ month: "2026-11", total_amount: money(1638.25) })) },
  { match: /\/credit-cards\/2\/invoices\/current$/, reply: () => o.cur2 ?? ok(invoiceWire({ month: "2026-12", closing_date: "2026-12-10", due_date: "2026-12-17", total_amount: money(529.41) })) },
  { match: /\/credit-cards\/1\/invoices\/2026\/11$/, reply: () => ok(invoiceWire({ month: "2026-11", total_amount: money(1638.25) })) },
  { match: /\/credit-cards\/1\/invoices\/2026\/10$/, reply: () => ok(invoiceWire({ month: "2026-10", status: "paid", total_amount: money(1164.3) })) },
  { match: /\/credit-cards\/2\/invoices\/2026\/11$/, reply: () => ok(invoiceWire({ month: "2026-11", status: "closed", is_overdue: true, due_date: "2026-11-17", total_amount: money(315.76) })) },
  { match: /\/credit-cards\/2\/invoices\/2026\/12$/, reply: () => ok(invoiceWire({ month: "2026-12", total_amount: money(529.41) })) },
  { match: /\/credit-cards\/\d+\/future-commitments$/, reply: () => o.future ?? ok(structuredClone(futuros)) },
  { match: /\/transactions$/, reply: () => o.tx ?? ok({ data: [], pagination: { total: 0 } }) },
];

const mount = () => render(<CardHomePage organizationId="org-1" navigate={() => {}} />);

describe("CardHomePage (FE-T03)", () => {
  it("sem nenhum cartão: o estado vazio, nunca blocos zerados", async () => {
    http = installHttp(routes({ cards: ok([]) }));
    mount();
    expect(await screen.findByText("Você ainda não tem cartões")).toBeTruthy();
    expect(screen.queryByText(/A pagar até/)).toBeNull();
  });

  it("lista de cartões falhou: erro com tentar de novo, não 'sem cartões'", async () => {
    http = installHttp(routes({ cards: fail(500) }));
    mount();
    expect(await screen.findByText("Não foi possível carregar seus cartões.")).toBeTruthy();
    expect(screen.queryByText("Você ainda não tem cartões")).toBeNull();
  });

  it("A pagar soma as vencidas e o foco dos cartões (tudo de hooks reais sobre HTTP)", async () => {
    http = installHttp(routes());
    mount();
    await waitFor(() => expect(screen.getByTestId("card-home-page")).toBeTruthy());
    expect(await screen.findByText(/A pagar até/)).toBeTruthy();
    expect(screen.getAllByText(/fatura/i).length).toBeGreaterThan(0);
  });

  // Cada pedido de compromissos futuros é pesado no servidor: o bloco do cartão em foco e os avisos dividem o mesmo pedido,
  // e nenhum cartão é pedido duas vezes (antes eram duas formas diferentes do mesmo pedido para o cartão em foco).
  it("compromissos futuros: só o cartão da frente pede, na forma única de 24 meses com inventário e saldo; o resumo vem na home", async () => {
    http = installHttp(routes());
    mount();
    expect(await screen.findByText(/A pagar até/)).toBeTruthy();
    await waitFor(() => expect(http.count(/\/future-commitments$/)).toBe(1));
    expect(http.count(/\/credit-cards\/home$/)).toBe(1);
    const [front] = http.calls.filter((c) => /\/future-commitments$/.test(c.path));
    expect(front.params).toMatchObject({ months: 24, include_inventory: true, include_remaining: true });
    // O "termina em breve" de todos os cartões veio no resumo da home, não de um pedido por cartão.
    const home = http.served.filter((c) => /\/future-commitments$/.test(c.path)).map((c) => c.path).sort();
    expect(home).toEqual(["/credit-cards/1/future-commitments", "/credit-cards/2/future-commitments"]);
  });

  it("a home que não carregou: nenhum total, o erro dos cartões com tentar de novo", async () => {
    http = installHttp([{ match: /\/credit-cards\/home$/, reply: () => fail(500) }, ...routes()]);
    mount();
    expect(await screen.findByText("Não foi possível carregar seus cartões.")).toBeTruthy();
    expect(screen.queryByText(/A pagar até/)).toBeNull();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
  });

  // Os resumos dos cartões são lidos juntos: se falham, a lista continua (dá para adicionar, editar, escolher um cartão) e o
  // "A pagar" diz quais cartões não somou, em vez de a tela toda virar erro.
  it("resumos que o servidor não leu: a lista fica, nenhum total, o aviso nomeia os cartões", async () => {
    http = installHttp(routes({ cur2: fail(500) }));
    mount();
    expect(await screen.findByText("Não foi possível somar as faturas de Principal, Loja.")).toBeTruthy();
    expect(screen.queryByText("Não foi possível carregar seus cartões.")).toBeNull();
    expect(screen.queryByText(/A pagar até/)).toBeNull();
    expect(screen.getAllByText(/4821/).length).toBeGreaterThan(0);
  });

  it("compras recentes vazias: texto de vazio do cartão em foco", async () => {
    http = installHttp(routes());
    mount();
    const block = await screen.findByLabelText("Últimas compras");
    await waitFor(() => expect(within(block).getByText("Nenhuma compra neste cartão ainda.")).toBeTruthy());
  });

  // D1: o servidor guarda cada parcela como uma transação datada pelo VENCIMENTO. Sem `purchases_only`, `date desc` põe as
  // parcelas futuras do Notebook (fev–jul/27) no topo; com ele, a lista é de compras, uma vez cada, pela data da compra.
  const parcel = (n, due) => ({ id: `nb${n}`, description: "Notebook Dell", date: due, type: "expense", value: 489.9, value_currency: "BRL", installment_info: [{ installment_number: n, total_installments: 10, due_date: due, amount: money(489.9), purchase_date: "2026-11-02" }] });
  const cash = (id, description, day) => ({ id, description, date: `${day}T12:00:00`, type: "expense", value: 50, value_currency: "BRL", installment_info: null });
  const serverTx = (call) => {
    const futureParcels = ["2027-07-14", "2027-06-14", "2027-05-14", "2027-04-14", "2027-03-14", "2027-02-14"].map((due, i) => parcel(10 - i, due));
    if (call.params.purchases_only !== true) return ok({ data: futureParcels, pagination: { total: 14 } });
    return ok({ data: [cash("c2", "Padaria", "2026-11-25"), cash("c1", "Mercado", "2026-11-20"), parcel(1, "2026-12-14")], pagination: { total: 3 } });
  };

  it("Últimas compras: compras reais pela data da compra, a parcelada UMA vez com a data da compra e nunca como parcela futura", async () => {
    http = installHttp(routes({ cards: ok([principal]) }).map((r) => (String(r.match) === String(/\/transactions$/) ? { ...r, reply: serverTx } : r)));
    mount();
    const block = await screen.findByLabelText("Últimas compras");
    await waitFor(() => expect(block.querySelectorAll("[data-purchase]").length).toBe(3));
    const lines = [...block.querySelectorAll("[data-purchase]")].map((l) => l.textContent);
    expect(lines[0]).toContain("Padaria");
    expect(lines[0]).toContain("25/11");
    expect(lines[1]).toContain("Mercado");
    expect(lines[1]).toContain("20/11");
    expect(lines[2]).toContain("Notebook Dell");
    expect(lines[2]).toContain("02/11");
    expect(lines[2]).toContain("parcela 1/10");
    expect(lines[2]).not.toContain("14/12");
    const asked = http.calls.find((c) => /\/transactions$/.test(c.path) && c.params.credit_card_id === 1);
    expect(asked.params).toMatchObject({ purchases_only: true, sort_by: "date", sort_order: "desc" });
  });
});
