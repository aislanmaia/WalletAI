/** @vitest-environment jsdom */

import React, { useState } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { AlertsDrawer } from "../AlertsDrawer.jsx";
import { useInvoicesOverview } from "../../../../test/useInvoicesOverviewHarness.js";
import { withInvoiceAlerts } from "../overviewAlertsView.js";

/** Detalhe do aviso "Fatura do X vence em N dias" na gaveta (#374), aberto a partir da lista. Relógio: 27/11/2026. */
const ORG = "11111111-1111-4111-8111-111111111111";
const TODAY = "2026-11-27";
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 27, 12, 0, 0));
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const money = (amount) => ({ amount, currency: "BRL" });
const CARD = {
  id: 1, public_id: "00000000-0000-4000-8000-000000000001", organization_id: ORG, last4: "1093", brand: "Visa", due_day: 2,
  closing_day: 25, description: "Viagem", color: "#2563EB", currency: "BRL", credit_limit: money("3000.00"),
  available_limit: money("2687.10"), used_limit: money("312.90"), limit_usage_percent: 10,
};
const closed = (over = {}) => ({
  month: "2026-11", due_date: "2026-12-02", closing_date: "2026-11-25", status: "closed", is_overdue: false, paid_date: null,
  total_amount: money("312.90"), items: [], items_count: 1, days_until_due: 5, previous_month_total: null,
  month_over_month_change: null, limit_usage_percent: 10, category_breakdown: [], ...over,
});
const calls = [];
function serve(invoice = closed()) {
  calls.length = 0;
  server.use(
    http.get("*/v1/credit-cards", () => HttpResponse.json([CARD])),
    http.get("*/v1/credit-cards/:id/invoices/current", () => HttpResponse.json(null)),
    http.get("*/v1/credit-cards/:id/invoices/:y/:m", ({ params }) => HttpResponse.json(params.m === "11" ? invoice : null)),
    http.patch("*/v1/credit-cards/:id/invoices/:y/:m/mark-paid", ({ params }) => {
      calls.push(`mark-paid ${params.id} ${params.y}-${params.m}`);
      return HttpResponse.json({ card_id: 1, year: 2026, month: 11, status: "paid", paid_date: TODAY });
    }),
    http.patch("*/v1/credit-cards/:id/invoices/:y/:m/unmark-paid", ({ params }) => {
      calls.push(`unmark-paid ${params.id} ${params.y}-${params.m}`);
      return HttpResponse.json({ card_id: 1, year: 2026, month: 11, status: "closed", paid_date: null });
    }),
  );
}

const SERVER_RESPONSE = {
  as_of_date: TODAY, period_start: "2026-11-01", period_end: "2026-11-30", counts: { urgent: 0, attention: 0, on_track: 0 }, alerts: [],
};
const onNav = vi.fn();
const onChanged = vi.fn();
function Harness() {
  const invoices = useInvoicesOverview({ organizationId: ORG, enabled: true, today: TODAY, refreshKey: 0 });
  const [alertId, setAlertId] = useState(null);
  const response = withInvoiceAlerts(SERVER_RESPONSE, invoices.entries, TODAY);
  if (invoices.status !== "ready") return null;
  return (
    <AlertsDrawer
      response={response} organizationId={ORG} alertId={alertId} isMobile={false} invoices={invoices} todayYmd={TODAY}
      onInvoicePaidChanged={onChanged} onSelect={setAlertId} onClose={vi.fn()} onNav={onNav}
    />
  );
}
const norm = (el) => el.textContent.replace(/\s+/g, " ").trim();
// A frase vem em pedaços (o prazo em negrito): procura pela linha inteira.
const findRow = async (text = "Fatura do Viagem vence em 5 dias") => {
  await waitFor(() => expect(screen.getAllByTestId("alerts-row").some((r) => norm(r).endsWith(text))).toBe(true));
  return screen.getAllByTestId("alerts-row").find((r) => norm(r).endsWith(text));
};

describe("detalhe do aviso de fatura na gaveta (#374)", () => {
  it("abre pela lista com valor, status, vencimento, dias, % do limite e limite livre", async () => {
    serve();
    render(<Harness />);
    fireEvent.click(await findRow());
    const d = await screen.findByTestId("alert-detail");
    expect(within(d).getByTestId("invoice-amount")).toHaveTextContent("R$ 312,90");
    expect(within(d).getByText("Fechada em 25 nov")).toBeInTheDocument();
    expect(within(d).getByText("vence 2 dez")).toBeInTheDocument();
    expect(within(d).getByText("Vence em 5 dias")).toBeInTheDocument();
    expect(within(d).getByText("10% do limite · R$ 2.687,10 livres")).toBeInTheDocument();
    expect(within(d).getByRole("button", { name: "Marcar como paga" })).toBeInTheDocument();
    // "‹ Avisos" volta para a lista.
    fireEvent.click(within(d).getByRole("button", { name: /Avisos/ }));
    expect(await screen.findByTestId("alerts-group-attention")).toBeInTheDocument();
  });

  it("marcar como paga no detalhe atualiza o aviso na hora e dá para desfazer", async () => {
    serve();
    render(<Harness />);
    fireEvent.click(await findRow());
    let d = await screen.findByTestId("alert-detail");
    fireEvent.click(within(d).getByRole("button", { name: "Marcar como paga" }));
    await waitFor(() => expect(within(screen.getByTestId("alert-detail")).getByRole("button", { name: "Desfazer pagamento" })).toBeInTheDocument());
    expect(calls).toEqual(["mark-paid 1 2026-11"]);
    expect(onChanged).toHaveBeenCalled();
    d = screen.getByTestId("alert-detail");
    expect(within(d).getByText("Paga")).toBeInTheDocument();
    expect(within(d).queryByRole("button", { name: "Marcar como paga" })).toBeNull();
    fireEvent.click(within(d).getByRole("button", { name: "Desfazer pagamento" }));
    await waitFor(() => expect(within(screen.getByTestId("alert-detail")).getByRole("button", { name: "Marcar como paga" })).toBeInTheDocument());
    expect(calls).toEqual(["mark-paid 1 2026-11", "unmark-paid 1 2026-11"]);
  });

  it("'Ver fatura' abre a fatura daquele cartão e fechar a gaveta não é preciso para pagar", async () => {
    serve();
    render(<Harness />);
    fireEvent.click(await findRow());
    const d = await screen.findByTestId("alert-detail");
    fireEvent.click(within(d).getByRole("button", { name: "Ver fatura" }));
    expect(onNav).toHaveBeenCalledWith("cards", { path: "/cards/00000000-0000-4000-8000-000000000001/invoices/2026/11" });
  });

  it("fatura vencida: o detalhe mostra 'Vencida' e oferece pagar", async () => {
    serve(closed({ is_overdue: true, due_date: "2026-11-20" }));
    render(<Harness />);
    fireEvent.click(await findRow("Fatura do Viagem venceu há 7 dias"));
    const d = await screen.findByTestId("alert-detail");
    expect(within(d).getByText("Vencida")).toBeInTheDocument();
    expect(within(d).getByText("venceu 20 nov")).toBeInTheDocument();
    expect(within(d).getByRole("button", { name: "Marcar como paga" })).toBeInTheDocument();
  });
});
