// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardDetailFrame } from "../CardDetailPage.jsx";
import { ORG, PUB, cardWire, entry, futureWire, histRow, historyWire, invoiceWire, money, routesFor } from "./cardDetailFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * BUG-02 (G6): cartão que fecha no dia 1. Em 03/12 dezembro já fechou e a ABERTA é a de janeiro, ainda sem compra:
 * `invoices/current` devolve null (empty_as_null) e o histórico termina em dezembro. A aberta vem só de `by_invoice`
 * (status "open"). Mês sem nada (previsto R$ 0,00 e nenhum lançado) não vira tile.
 */
const text = (el) => el.textContent.replace(/ /g, " ");
let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

const CARD = cardWire({ closing_day: 1, due_day: 8 });
const DEC = invoiceWire({ invoice_id: 301, month: "2026-12", closing_date: "2026-12-01", due_date: "2026-12-08", total_amount: money(1165.18), items_count: 2 });
const HISTORY = historyWire([{ ...histRow(12, 1165.18, "open"), invoice_id: 301, due_date: "2026-12-08", closing_date: "2026-12-01" }]);
const zero = { installments_amount: money(0), posted_amount: money(0), projected_total: money(0) };
const FUTURE = futureWire({
  by_invoice: [entry(2026, 12, "closed"), entry(2027, 1, "open", zero), entry(2027, 2, "forecast", zero), entry(2027, 3, "forecast", zero), entry(2027, 4, "forecast", { installments_amount: money(300), posted_amount: money(300), projected_total: money(300) })],
});

function mount(routes, mobile = false) {
  vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0));
  http = installHttp(routes);
  return render(<CardDetailFrame cardPublicId={PUB} tab="invoices" year={2026} month={12} navigate={vi.fn()} isMobile={mobile} organizationId={ORG}
    onReconcileInvoice={vi.fn()} onNewItem={vi.fn()} onNewCardRefund={vi.fn()} />);
}

describe("Aberta sem compras que só existe em by_invoice (BUG-02)", () => {
  it("a linha tem dezembro (fechada), janeiro (aberta, 'Sem compras neste ciclo', valor '—') e só as previstas com algo", async () => {
    mount(routesFor({ cards: [CARD], invoice: DEC, history: HISTORY, current: null, future: FUTURE }));
    await screen.findByTestId("invoice-panel");
    const rows = screen.getAllByTestId("strip-tile").map((t) => [t.getAttribute("data-kind"), text(t)]);
    expect(rows).toEqual([
      ["past", expect.stringContaining("dezembro")],
      ["open", "janeiroSem compras neste ciclo"],
      ["forecast", "abril · prevista" + "R$ 300,00R$ 300,00 já lançados"],
    ]);
    expect(rows.map(([, t]) => t).join("|")).not.toContain("R$ 0,00");
    expect(rows[1][1]).not.toMatch(/—|R\$/); // aberta vazia: sem linha de valor
  });

  it("celular: o chip da aberta vazia também não tem valor nem '—'", async () => {
    mount(routesFor({ cards: [CARD], invoice: DEC, history: HISTORY, current: null, future: FUTURE }), true);
    await screen.findByTestId("invoice-panel");
    const open = screen.getAllByTestId("strip-tile").find((t) => t.getAttribute("data-kind") === "open");
    expect(text(open)).toBe("jan · aberta");
  });

  it("aberta vazia vinda de /current (sem lançamento) também não mostra valor", async () => {
    const JAN = invoiceWire({ invoice_id: 302, month: "2027-01", closing_date: "2027-01-01", due_date: "2027-01-08", total_amount: money(0), items_count: 0 });
    mount(routesFor({ cards: [CARD], invoice: JAN, history: HISTORY, current: JAN, future: FUTURE }));
    await screen.findByTestId("invoice-panel");
    const open = screen.getAllByTestId("strip-tile").find((t) => t.getAttribute("data-kind") === "open");
    expect(text(open)).toBe("janeiroSem compras neste ciclo");
  });
});
