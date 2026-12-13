// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardDetailFrame } from "../../cardDetail/CardDetailPage.jsx";
import { ORG, PUB, TODAY_DATE, byInvoiceWire, cardWire, futureWire, money, remainingWire, routesFor } from "./commitmentsFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

function mount({ routes = routesFor() } = {}) {
  http = installHttp(routes);
  return render(<CardDetailFrame cardPublicId={PUB} tab="commitments" navigate={vi.fn()} isMobile={false} organizationId={ORG} onReconcileInvoice={vi.fn()} onNewItem={vi.fn()} onNewCardRefund={vi.fn()} />);
}
const text = (el) => el.textContent.replace(/\u00a0/g, " ");
const rows = () => within(screen.getByTestId("installments-section")).getAllByTestId("installment-row");

describe("Garantias do T09 que só os dados certos provam", () => {
  it("o total da prevista vem do by_invoice, nunca do monthly_breakdown (mesmo preenchido e divergente)", async () => {
    const monthly = [
      { year: 2026, month: 12, month_name: "Dezembro", total_amount: 999.99, limit_usage_percent: 12, installments_count: 1, top_installments: [] },
      { year: 2027, month: 1, month_name: "Janeiro", total_amount: 5555.55, limit_usage_percent: 70, installments_count: 9, top_installments: [] },
    ];
    mount({ routes: routesFor({ future: futureWire({ monthly_breakdown: monthly }) }) });
    const col = await screen.findByTestId("forecast-column");
    expect(text(within(col).getByTestId("forecast-label"))).toBe("Fatura de dezembro · já prevista");
    expect(text(within(col).getByTestId("forecast-total"))).toBe("R$ 1.201,17");
    expect(within(col).getAllByTestId("legend-item").map((el) => text(el))).toEqual(["Parcelas R$ 764,07", "Assinaturas R$ 238,10", "Plano anual R$ 199,00"]);
    expect(document.body.textContent).not.toMatch(/999,99|5\.555,55/);
  });

  it("fatura vencida não paga ANTES da aberta, com o Notebook em 2/10: a lista segue 'faltam 7' (3/10 na aberta) e 'Quando alivia' não muda", async () => {
    const by = byInvoiceWire();
    // oct/26 is unpaid and still holds the Notebook at 2/10, so its remaining_amount counts that installment too (9 unpaid, 4.409,10)
    const notebook2 = by[0].installments.find((i) => i.series_id === "s-notebook");
    const overdue = { ...by[0], invoice: { year: 2026, month: 10 }, status: "overdue", installments: [{ ...notebook2, installment_number: 2 }], installments_amount: money(489.9), posted_amount: money(489.9), recurring_posted_amount: money(0), projected_total: money(489.9) };
    const base = remainingWire();
    const remaining = remainingWire({ series: base.series.map((s) => (s.series_id === "s-notebook" ? { ...s, remaining_installments: 9, remaining_amount: money(4409.1) } : s)) });
    mount({ routes: routesFor({ future: futureWire({ by_invoice: [overdue, ...by], remaining_balance: remaining }) }) });
    const section = await screen.findByTestId("installments-section");
    await within(section).findAllByTestId("installment-row");
    const notebook = rows().find((r) => text(r).includes("Notebook Dell"));
    expect(text(notebook)).toContain("3/10");
    expect(text(notebook)).toContain("faltam 7 · R$ 3.429,30");
    expect(text(notebook)).not.toContain("2/10");
    expect(text(notebook)).toContain("na fatura de jun/27");
    const card = await screen.findByTestId("relief-card");
    expect(within(card).getAllByTestId("relief-row").map((r) => text(r))).toEqual([
      "Fatura de julho/27termina Notebook Dell (10/10)−R$ 489,90",
      "Fatura de agosto/27termina Geladeira Brastemp Frost Free Inverse 462 litros (12/12)−R$ 274,13",
    ]);
    expect(text(card)).toContain("Até lá, falta pagar R$ 5.622,62 em parcelas.");
    expect(text(await screen.findByTestId("forecast-total"))).toBe("R$ 1.201,17");
  });

  it("cartão em dólar: US$ no topo, na lista, na Escada, no gráfico e nos rodapés; nunca R$", async () => {
    mount({ routes: routesFor({ cards: [cardWire({ currency: "USD" })], future: futureWire({ by_invoice: byInvoiceWire().map((e) => ({ ...e, installments_amount: { ...e.installments_amount, currency: "USD" } })) }) }) });
    expect(text(await screen.findByTestId("forecast-total"))).toBe("US$ 1.201,17");
    expect(text(screen.getByTestId("ratio-column"))).toContain("US$");
    const section = await screen.findByTestId("installments-section");
    await within(section).findAllByTestId("installment-row");
    expect(text(rows()[0])).toMatch(/US\$ /);
    expect(text(await screen.findByTestId("relief-card"))).toContain("−US$ 489,90");
    expect(text(screen.getByTestId("relief-card"))).toContain("Até lá, falta pagar US$ 5.622,62 em parcelas.");
    await waitFor(() => expect(within(screen.getByTestId("commitments-chart")).getAllByTestId("commitment-bar").length).toBeGreaterThan(5));
    for (const bar of within(screen.getByTestId("commitments-chart")).getAllByTestId("commitment-bar")) expect(bar.getAttribute("aria-label")).toMatch(/US\$/);
    fireEvent.click(within(section).getByRole("button", { name: "Escada por fatura" }));
    const ladder = await screen.findByTestId("installment-ladder");
    for (const cell of within(ladder).getAllByTestId("ladder-cell")) if (cell.getAttribute("aria-label") !== "sem parcela") expect(cell.getAttribute("aria-label") ?? text(cell)).toMatch(/US\$|\d/);
    // never "R$" anywhere on the screen, in text, labels or titles
    expect(document.body.textContent).not.toContain("R$");
    for (const el of document.body.querySelectorAll("[aria-label],[title]")) expect(`${el.getAttribute("aria-label")} ${el.getAttribute("title")}`).not.toContain("R$");
  });
});
