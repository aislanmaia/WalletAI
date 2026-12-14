/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { HttpResponse, http } from "msw";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { FAKE_TODAY, apiAccountBalance, balanceSummary, dashboardApi, defaultSummary } from "../../../test/fakeDashboardApi.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";

/**
 * Desfazer pagamento devolve o Saldo total (BUG-03): o servidor fica com o saldo certo a cada passo
 * (pago = 3.361,75; desfeito = 5.000) e a tela precisa lê-lo de novo sem recarregar a página.
 */
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>,
  CartesianGrid: () => null,
  ComposedChart: ({ children }) => <div>{children}</div>,
  Line: () => null,
  ReferenceLine: () => null,
  Tooltip: () => null,
  XAxis: () => null,
  YAxis: () => null,
}));

const server = setupServer();
let api;
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(deviceAheadOfOrg(FAKE_TODAY));
  localStorage.clear();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const PRINCIPAL = { id: 7, public_id: "00000000-0000-4000-8000-000000000007", description: "Principal", brand: "Visa", last4: "4821", currency: "BRL", credit_limit: { amount: "4000.00", currency: "BRL" }, available_limit: { amount: "2000.00", currency: "BRL" }, limit_usage_percent: 50 };
const INVOICE = { month: "2026-04", due_date: "2026-04-15", closing_date: "2026-04-10", status: "closed", is_overdue: false, paid_date: null, total_amount: { amount: "1638.25", currency: "BRL" } };
const BEFORE = 5000;
const AFTER_PAY = 3361.75;

/** O saldo que o servidor devolve depende de a fatura estar paga agora (pagamentos - desfeitos). */
const serverBalance = () => (api.calls.markPaid.length - api.calls.unmarkPaid.length > 0 ? AFTER_PAY : BEFORE);

function serve() {
  api = dashboardApi({
    summary: { ...defaultSummary(), total_transactions: 3 },
    balanceSummary: balanceSummary(BEFORE),
    accounts: [{ id: "a0", name: "Conta corrente", type: "checking", institution: "Banco", include_in_total: true }],
    alerts: [],
    cards: [PRINCIPAL],
    closedInvoices: { 7: { "2026-04": INVOICE } },
  });
  server.resetHandlers(
    http.get("*/v1/balances", ({ request }) => {
      if (new URL(request.url).searchParams.get("at_date")) return HttpResponse.json({ detail: "x" }, { status: 503 });
      const amount = serverBalance();
      return HttpResponse.json({
        as_of: "2026-04-15T12:00:00",
        total: { amount: String(amount), currency: "BRL" },
        accounts: [apiAccountBalance({ id: "a0", name: "Conta corrente", balance: amount, currency: "BRL" })],
      });
    }),
    ...api.handlers,
  );
}

async function renderDash(props = {}) {
  render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: false, ...props }} dataMode="live" organizationId="org-undo" declaredMonthlyIncome={4800} onNewTx={vi.fn()} />
    </FinclaPageContext.Provider>,
  );
  await screen.findByTestId("alerts-card");
}

const saldo = () => screen.getByTestId("overview-balance-BRL").textContent.replace(/\s+/g, " ").trim();
const conta = () => within(screen.getByTestId("overview-account-row")).getByText(/R\$/).textContent.replace(/\s+/g, " ").trim();
const faturasCard = () => screen.getByTestId("invoices-card");

describe("Desfazer pagamento devolve o saldo (BUG-03)", () => {
  it("pelo card de faturas: paga (cai) e desfaz (volta), com a conta junto, sem recarregar", async () => {
    serve();
    await renderDash();
    await waitFor(() => expect(saldo()).toBe("R$ 5.000,00"));
    fireEvent.click(within(faturasCard()).getByRole("button", { name: "Marcar como paga" }));
    await waitFor(() => expect(saldo()).toBe("R$ 3.361,75"));
    fireEvent.click(await within(faturasCard()).findByRole("button", { name: "Desfazer pagamento" }));
    await waitFor(() => expect(saldo()).toBe("R$ 5.000,00"));
    expect(conta()).toBe("R$ 5.000,00");
  });

  it("pelo detalhe do aviso na gaveta: o saldo por trás volta ao desfazer", async () => {
    serve();
    await renderDash();
    fireEvent.click(screen.getByTestId("alerts-card"));
    const drawer = await screen.findByTestId("alerts-drawer");
    fireEvent.click(within(drawer).getAllByTestId("alerts-row").find((r) => r.textContent.includes("Fatura do Principal")));
    fireEvent.click(await within(await screen.findByTestId("alert-detail")).findByRole("button", { name: "Marcar como paga" }));
    await waitFor(() => expect(saldo()).toBe("R$ 3.361,75"));
    fireEvent.click(await within(screen.getByTestId("alert-detail")).findByRole("button", { name: "Desfazer pagamento" }));
    await waitFor(() => expect(saldo()).toBe("R$ 5.000,00"));
  });

  it("pagar pelo topo e desfazer pelo card: o saldo volta", async () => {
    serve();
    await renderDash();
    fireEvent.click(screen.getByTestId("overview-statement-action"));
    await waitFor(() => expect(saldo()).toBe("R$ 3.361,75"));
    fireEvent.click(await within(faturasCard()).findByRole("button", { name: "Desfazer pagamento" }));
    await waitFor(() => expect(saldo()).toBe("R$ 5.000,00"));
  });
});
