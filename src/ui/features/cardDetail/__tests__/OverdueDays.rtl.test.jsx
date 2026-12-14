// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardDetailFrame } from "../CardDetailPage.jsx";
import { ORG, PUB, cardWire, entry, futureWire, histRow, historyWire, invoiceWire, money, routesFor } from "./cardDetailFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * BUG-03 (G6): `GET /invoices/{y}/{m}` e o histórico não trazem `days_overdue` (só `/overdue-invoices`). Dentro do cartão a
 * vencida tem de dizer "Vencida há 10 dias" e "venceu há 10 dias", contando do vencimento até o "hoje" LOCAL.
 */
const text = (el) => el.textContent.replace(/ /g, " ");
let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

const CARD = cardWire({ closing_day: 16, due_day: 23 });
const NOV = invoiceWire({ invoice_id: 401, month: "2026-11", closing_date: "2026-11-16", due_date: "2026-11-23", is_overdue: true, total_amount: money(315.76), items_count: 3 });
const HISTORY = historyWire([{ ...histRow(11, 315.76, "open"), invoice_id: 401, due_date: "2026-11-23", closing_date: "2026-11-16", is_overdue: true }]);

describe("Vencida dentro do cartão (BUG-03)", () => {
  it("a tile e a linha do ciclo dizem há quantos dias, contados do vencimento até hoje (local, 03/12)", async () => {
    vi.setSystemTime(new Date(2026, 11, 4, 0, 30, 0)); // aparelho já em 04/12, organização ainda em 03/12 (T22)
    http = installHttp(routesFor({ cards: [CARD], invoice: NOV, history: HISTORY, current: null, future: futureWire({ by_invoice: [entry(2026, 12, "open")] }) }));
    render(<CardDetailFrame cardPublicId={PUB} tab="invoices" year={2026} month={11} navigate={vi.fn()} isMobile={false} organizationId={ORG}
      onReconcileInvoice={vi.fn()} onNewItem={vi.fn()} onNewCardRefund={vi.fn()} />);
    await screen.findByTestId("invoice-panel");
    const tile = screen.getAllByTestId("strip-tile").find((t) => text(t).startsWith("novembro"));
    expect(text(tile)).toContain("Vencida há 10 dias");
    expect(text(screen.getByTestId("cycle-timeline"))).toContain("venceu há 10 dias");
  });
});
