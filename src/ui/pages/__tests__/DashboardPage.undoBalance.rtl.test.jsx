/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { FAKE_TODAY, FIXTURE_ORG_ID, invoiceItem, money, overviewApi, overviewResponse } from "../../../test/fakeOverviewApi.js";
import { balanceOf } from "../../../test/fakeOverviewScreenA.js";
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

const BEFORE = 5000;
const AFTER_PAY = 3361.75;
const AMOUNT = 1638.25;

/** O saldo e as faturas que o servidor devolve dependem de a fatura estar paga agora (pagamentos - desfeitos): paga some de `invoices_due` e dos avisos. */
const paidNow = () => api.calls.markPaid.length - api.calls.unmarkPaid.length > 0;

function respond() {
  const due = invoiceItem({ amount: money(AMOUNT), due_date: "2026-12-15", days_until_due: 0, due_soon: true });
  const base = overviewResponse();
  const unpaid = !paidNow();
  return overviewResponse({
    balance: balanceOf({ total: unpaid ? BEFORE : AFTER_PAY, accounts: [{ account_id: "a0", name: "Conta corrente", institution: "Banco", balance: unpaid ? BEFORE : AFTER_PAY }] }),
    assessment: unpaid
      ? { situation: { code: "invoice_due_today", level: "urgent", figures: { card_id: 7, public_id: due.public_id, card_description: "Principal", brand: "Visa", last4: "4821", short_name_needs_last4: false, invoice_month: "2026-12", amount: money(AMOUNT), invoice_status: "closed", can_mark_paid: true } }, status: "needs_attention", verdict: "attention" }
      : {},
    invoices_due: { items: unpaid ? [due] : [], total_due_by_currency: unpaid ? [money(AMOUNT)] : [] },
    alerts: { items: unpaid ? [{ ...base.alerts.items[0], invoice: { ...base.alerts.items[0].invoice, amount: money(AMOUNT), due_date: "2026-12-15", days_until_due: 0 } }] : [] },
  });
}

function serve() {
  api = overviewApi({ respond });
  server.resetHandlers(...api.handlers);
}

async function renderDash(props = {}) {
  render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: false, ...props }} dataMode="live" organizationId={FIXTURE_ORG_ID} onNewTx={vi.fn()} />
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
