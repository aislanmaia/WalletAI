// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardDetailFrame } from "../../cardDetail/CardDetailPage.jsx";
import { ORG, PUB, TODAY_DATE, byInvoiceWire, cardWire, fail, futureWire, money, ok, recurringWire, routesFor } from "./commitmentsFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

export function mount({ routes = routesFor(), props = {} } = {}) {
  http = installHttp(routes);
  const navigate = vi.fn();
  const view = render(<CardDetailFrame cardPublicId={PUB} tab="commitments" navigate={navigate} isMobile={false} organizationId={ORG} onReconcileInvoice={vi.fn()} onNewItem={vi.fn()} onNewCardRefund={vi.fn()} {...props} />);
  return { navigate, ...view };
}
const text = (el) => el.textContent.replace(/ /g, " ");
const top = () => screen.findByTestId("commitments-summary");
const cents = (s) => Math.round(Number(s.replace(/[^\d,]/g, "").replace(",", ".")) * 100);

describe("Topo 'já prevista' (CP.05–CP.07, N57a, N57b)", () => {
  it("dez/26: R$ 1.201,17 = 764,07 + 238,10 + 199,00, com a legenda cor · nome · valor", async () => {
    mount();
    const card = await top();
    const col = await within(card).findByTestId("forecast-column");
    expect(text(within(col).getByTestId("forecast-label"))).toBe("Fatura de dezembro · já prevista");
    expect(text(within(col).getByTestId("forecast-total"))).toBe("R$ 1.201,17");
    const legend = within(col).getAllByTestId("legend-item");
    expect(legend.map((el) => text(el))).toEqual(["Parcelas R$ 764,07", "Assinaturas R$ 238,10", "Plano anual R$ 199,00"]);
    // the sum of the parts is the total, in cents
    const parts = legend.map((el) => cents(text(el).split("R$")[1]));
    expect(parts.reduce((a, b) => a + b, 0)).toBe(cents("1.201,17"));
    // each legend item has its colour, and no part is a stripe pattern
    for (const swatch of col.querySelectorAll("[data-swatch]")) expect(swatch.style.background).not.toMatch(/gradient/);
  });

  it("'Outras compras' só aparece quando passa de zero (4 partes) e a soma continua fechando", async () => {
    const by = byInvoiceWire();
    by[1] = { ...by[1], posted_amount: money(864.07), projected_total: money(1301.17) };
    mount({ routes: routesFor({ future: futureWire({ by_invoice: by }) }) });
    const col = await screen.findByTestId("forecast-column");
    const legend = within(col).getAllByTestId("legend-item").map((el) => text(el));
    expect(legend).toEqual(["Parcelas R$ 764,07", "Assinaturas R$ 238,10", "Plano anual R$ 199,00", "Outras compras R$ 100,00"]);
    expect(legend.reduce((a, l) => a + cents(l.split("R$")[1]), 0)).toBe(cents("1.201,17") + 10000);
  });

  it("sem fatura depois da aberta, o bloco 'já prevista' some e o resto fica", async () => {
    mount({ routes: routesFor({ future: futureWire({ by_invoice: byInvoiceWire({ count: 1 }) }) }) });
    await screen.findByText("Você gasta em assinaturas");
    expect(screen.queryByTestId("forecast-column")).toBeNull();
  });

  it("future-commitments com erro: mensagem do bloco, 'Tentar de novo' refaz só esse pedido", async () => {
    let fails = true;
    mount({ routes: routesFor({ future: () => (fails ? fail(500) : ok(futureWire())) }) });
    const msg = await screen.findAllByText("Não foi possível carregar a fatura prevista.");
    expect(msg).toHaveLength(1);
    const before = http.count(/recurring-charges$/);
    fails = false;
    fireEvent.click(within(screen.getByTestId("forecast-error")).getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByTestId("forecast-total")).toBeInTheDocument();
    expect(http.count(/recurring-charges$/)).toBe(before);
    expect(document.body.textContent).not.toContain("R$ 0,00");
  });
});

describe("Números (CP.08–CP.18, N59, N60a)", () => {
  it("Comprometimento 12,5% sem selo, com 'R$ 1.002,17 do limite de R$ 8.000,00'", async () => {
    mount();
    const col = await screen.findByTestId("ratio-column");
    expect(text(col)).toContain("Comprometimento mensal");
    expect(text(within(col).getByTestId("ratio-value"))).toBe("12,5%");
    expect(text(col)).toContain("R$ 1.002,17 do limite de R$ 8.000,00");
    expect(within(col).queryByText("Elevado")).toBeNull();
  });

  it("a partir de 30% mostra 'Elevado' e o ⓘ explica (hover/foco abrem, Esc fecha)", async () => {
    mount({ routes: routesFor({ cards: [cardWire({ credit_limit: money(3000) })] }) });
    const col = await screen.findByTestId("ratio-column");
    expect(text(within(col).getByTestId("ratio-value"))).toBe("33,4%");
    expect(within(col).getByText("Elevado")).toBeInTheDocument();
    const info = within(col).getByRole("button", { name: "Por que elevado" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.focus(info);
    expect(screen.getByRole("tooltip")).toHaveTextContent("A partir de 30% do limite comprometido por parcelas e assinaturas todo mês, consideramos o comprometimento elevado.");
    fireEvent.keyDown(info, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.mouseEnter(info);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.mouseLeave(info);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("sem limite: 'Limite não informado' e o link 'Informar limite'; nunca um percentual", async () => {
    mount({ routes: routesFor({ cards: [cardWire({ credit_limit: null })] }) });
    const col = await screen.findByTestId("ratio-column");
    expect(text(within(col).getByTestId("ratio-value"))).toBe("Limite não informado");
    expect(within(col).queryByText(/%/)).toBeNull();
    fireEvent.click(within(col).getByRole("button", { name: "Informar limite" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("'Quando alivia' = ago/27, 'última parcela na fatura de jul/27'; 'Você gasta' = R$ 238,10/mês e R$ 3.056,20 por ano", async () => {
    mount();
    const relief = await screen.findByTestId("relief-column");
    expect(text(relief)).toBe("Quando aliviaago/27última parcela na fatura de jul/27");
    const spend = screen.getByTestId("spend-column");
    expect(text(spend)).toBe("Você gasta em assinaturasR$ 238,10/mêsR$ 3.056,20 por ano");
  });

  it("sem parcelas a coluna 'Quando alivia' some; sem assinaturas a de 'Você gasta' some", async () => {
    mount({ routes: routesFor({ future: futureWire({ by_invoice: byInvoiceWire({ series: [] }), remaining_balance: { complete: true, series: [] } }), recurring: recurringWire({ items: [], alerts: [], other_accounts_count: 0, monthly_total: money(0), yearly_total: money(0) }) }) });
    await screen.findByTestId("commitments-empty");
    expect(screen.queryByTestId("relief-column")).toBeNull();
    expect(screen.queryByTestId("spend-column")).toBeNull();
  });
});
