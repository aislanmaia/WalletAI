// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { fail, hold, installHttp, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardDetailFrame } from "../CardDetailPage.jsx";
import { ORG, PUB, TODAY_DATE, cardWire, invoiceWire, money, routesFor } from "./cardDetailFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(TODAY_DATE.getTime() + 86400000)); /* aparelho um dia à frente da organização (T22) */ });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });
const text = (el) => el.textContent.replace(/ /g, " ");
const frame = (props = {}) => <CardDetailFrame cardPublicId={PUB} tab="invoices" year={2026} month={11} navigate={vi.fn()} organizationId={ORG} onReconcileInvoice={vi.fn()} {...props} />;
const mount = (routes, props) => { http = installHttp(routes); return render(frame(props)); };

describe("Erro nunca vira vazio; cada bloco tem 'Tentar de novo'", () => {
  it("fatura com erro: mensagem + Tentar de novo refaz só esse pedido", async () => {
    let n = 0;
    mount(routesFor({ extra: [{ method: "GET", match: /\/invoices\/2026\/11$/, reply: () => (++n === 1 ? fail(500) : ok(invoiceWire())) }] }));
    const err = await screen.findByTestId("invoice-panel-error");
    expect(text(err)).toContain("Não foi possível carregar esta fatura.");
    expect(document.body.textContent).not.toContain("Nenhum lançamento nesta fatura.");
    fireEvent.click(within(err).getByRole("button", { name: "Tentar de novo" }));
    expect(text(await screen.findByTestId("invoice-total"))).toBe("R$ 1.638,25");
    expect(http.count(/\/credit-cards$/)).toBe(1);
  });

  it("403: 'Você não tem acesso a esta fatura.' sem Tentar de novo", async () => {
    mount(routesFor({ extra: [{ method: "GET", match: /\/invoices\/2026\/11$/, reply: () => fail(403) }] }));
    const err = await screen.findByTestId("invoice-panel-error");
    expect(text(err)).toContain("Você não tem acesso a esta fatura.");
    expect(within(err).queryByRole("button")).toBeNull();
  });

  it("lista de cartões falhou ou cartão de outra organização: 'Não foi possível carregar este cartão.'", async () => {
    mount(routesFor({ extra: [{ method: "GET", match: /^\/credit-cards$/, reply: () => fail(500) }] }));
    expect(await screen.findByText("Não foi possível carregar este cartão.")).toBeTruthy();
    cleanup(); http.uninstall(); clearRequestMemory();
    mount(routesFor({ cards: [cardWire({ public_id: "99999999-9999-4999-8999-999999999999" })] }));
    expect(await screen.findByText("Não foi possível carregar este cartão.")).toBeTruthy();
    expect(within(screen.getByTestId("section-error")).getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
  });

  it("histórico falhou: linha das faturas e Evolução dizem 'Não foi possível carregar as faturas.'", async () => {
    mount(routesFor({ extra: [{ method: "GET", match: /\/invoices\/history$/, reply: () => fail(500) }] }));
    expect((await screen.findAllByText("Não foi possível carregar as faturas.")).length).toBeGreaterThan(0);
    expect(screen.queryByTestId("strip-tile")).toBeNull();
  });

  it("by_invoice falhou: só passadas + atual, sem link 'até …' e sem barra prevista", async () => {
    mount(routesFor({ extra: [{ method: "GET", match: /\/future-commitments$/, reply: () => fail(500) }] }));
    await screen.findByTestId("invoice-panel");
    const evo = await screen.findByTestId("evolution-block");
    await waitFor(() => expect(screen.getAllByTestId("strip-tile").some((t) => t.dataset.kind === "forecast")).toBe(false));
    expect(screen.queryByRole("button", { name: /até jul/ })).toBeNull();
    expect(within(evo).getAllByTestId("chart-bar").map((b) => text(b.lastChild))).not.toContain("dez · prevista");
  });

  it("resumo semanal e orçamentos falham sozinhos; o resto do painel e 'Resumo da fatura' continuam", async () => {
    mount(routesFor({ extra: [{ method: "GET", match: /^\/transactions\/summary$/, reply: () => fail(500) }, { method: "GET", match: /^\/budgets$/, reply: () => fail(500) }] }));
    expect(await screen.findByText("Não foi possível carregar o resumo.")).toBeTruthy();
    expect(await screen.findByText("Não foi possível carregar os orçamentos.")).toBeTruthy();
    expect(screen.getByText("Resumo da fatura")).toBeTruthy();
    expect(screen.getByTestId("invoice-total")).toBeTruthy();
  });
});

describe("Carregando e valores ausentes", () => {
  it("1ª visita: esqueleto sem dinheiro algum até a resposta chegar", async () => {
    const gate = hold();
    mount(routesFor({ extra: [{ method: "GET", match: /\/invoices\/2026\/11$/, reply: gate.reply }] }));
    await screen.findByTestId("invoice-panel-skeleton");
    expect(screen.queryByTestId("invoice-total")).toBeNull();
    expect(screen.queryByTestId("invoice-panel")).toBeNull();
    gate.release(ok(invoiceWire()));
    expect(await screen.findByTestId("invoice-total")).toBeTruthy();
  });

  it("selo da tile escolhida ('Aberta · fecha em 3 dias') quebra a linha e fica dentro da tile (nunca nowrap)", async () => {
    mount(routesFor());
    const tile = (await screen.findAllByTestId("strip-tile")).find((t) => t.dataset.selected === "true");
    const pill = within(tile).getByText("Aberta · fecha em 3 dias");
    expect(pill.style.whiteSpace).toBe("normal");
    expect(pill.style.maxWidth).toBe("100%");
    expect(text(tile)).toContain("R$ 1.638,25");
  });

  it("total ausente é '—', nunca R$ 0,00; anterior/média ausentes viram '—'", async () => {
    mount(routesFor({ invoice: invoiceWire({ total_amount: null, previous_month_total: null, six_month_average: null }) }));
    const p = await screen.findByTestId("invoice-panel");
    expect(text(within(p).getByTestId("invoice-total"))).toBe("—");
    expect(text(within(p).getByTestId("metric-previous"))).toContain("—");
    expect(text(within(p).getByTestId("metric-average"))).toContain("—");
    expect(text(p)).not.toContain("R$ 0,00");
  });

  it("moeda do cartão: cartão em USD nunca escreve R$", async () => {
    const usd = (v) => ({ amount: v.toFixed(2), currency: "USD" });
    mount(routesFor({ cards: [cardWire({ currency: "USD", credit_limit: usd(8000), used_limit: usd(1000) })], invoice: invoiceWire({ total_amount: usd(1638.25), previous_month_total: usd(1164.3), six_month_average: usd(1325.85) }) }));
    const p = await screen.findByTestId("invoice-panel");
    expect(text(within(p).getByTestId("invoice-total"))).toMatch(/US\$ 1\.638,25/);
    expect(text(p)).not.toContain("R$ ");
  });

  it("cartão arquivado: etiqueta 'Arquivado' e nenhuma ação de mudança", async () => {
    mount(routesFor({ cards: [cardWire({ archived_at: "2026-11-01T00:00:00" })], invoice: invoiceWire({ closing_date: "2026-11-25", due_date: "2026-12-02" }) }));
    const p = await screen.findByTestId("invoice-panel");
    expect(screen.getByText("Arquivado")).toBeTruthy();
    expect(within(p).queryByRole("button", { name: /Marcar como paga|Concilia/ })).toBeNull();
  });
});

describe("Troca de fatura, cartão e organização com resposta atrasada", () => {
  it("resposta atrasada da fatura anterior é descartada", async () => {
    const slow = hold();
    http = installHttp(routesFor({ extra: [
      { method: "GET", match: /\/invoices\/2026\/11$/, reply: slow.reply },
      { method: "GET", match: /\/invoices\/2026\/10$/, reply: () => ok(invoiceWire({ month: "2026-10", status: "paid", paid_date: "2026-11-07", closing_date: "2026-10-30", due_date: "2026-11-07", total_amount: money(1164.3) })) },
    ] }));
    const { rerender } = render(frame());
    await screen.findByTestId("invoice-panel-skeleton");
    rerender(frame({ month: 10 }));
    expect(text(await screen.findByTestId("invoice-total"))).toBe("R$ 1.164,30");
    slow.release(ok(invoiceWire()));
    await new Promise((r) => setTimeout(r, 20));
    expect(text(screen.getByTestId("invoice-total"))).toBe("R$ 1.164,30");
  });

  it("troca de organização: nada da anterior aparece, nem a resposta que chega depois", async () => {
    const slow = hold();
    http = installHttp(routesFor({ extra: [{ method: "GET", match: /\/invoices\/2026\/11$/, reply: (c) => (c.params.organization_id === ORG ? slow.reply() : ok(invoiceWire({ total_amount: money(99) }))) }] }));
    const { rerender } = render(frame());
    await screen.findByTestId("invoice-panel-skeleton");
    rerender(frame({ organizationId: "org-2" }));
    await waitFor(() => expect(text(screen.getByTestId("invoice-total"))).toBe("R$ 99,00"));
    slow.release(ok(invoiceWire()));
    await new Promise((r) => setTimeout(r, 20));
    expect(text(screen.getByTestId("invoice-total"))).toBe("R$ 99,00");
  });

  it("troca de cartão: a resposta atrasada do cartão anterior não aparece no novo", async () => {
    const slow = hold();
    const LOJA = "22222222-2222-4222-8222-222222222222";
    http = installHttp(routesFor({ cards: [cardWire(), cardWire({ id: 2, public_id: LOJA, description: "Loja", last4: "7710" })], extra: [
      { method: "GET", match: /\/credit-cards\/1\/invoices\/2026\/11$/, reply: slow.reply },
      { method: "GET", match: /\/credit-cards\/2\/invoices\/2026\/11$/, reply: () => ok(invoiceWire({ total_amount: money(99) })) },
    ] }));
    const { rerender } = render(frame());
    await screen.findByTestId("invoice-panel-skeleton");
    rerender(frame({ cardPublicId: LOJA }));
    await waitFor(() => expect(text(screen.getByTestId("invoice-total"))).toBe("R$ 99,00"));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Loja");
    slow.release(ok(invoiceWire()));
    await new Promise((r) => setTimeout(r, 20));
    expect(text(screen.getByTestId("invoice-total"))).toBe("R$ 99,00");
  });
});
