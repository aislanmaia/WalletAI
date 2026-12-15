// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardDetailFrame } from "../CardDetailPage.jsx";
import { ORG, PUB, TODAY_DATE, invoiceWire, money, routesFor } from "./cardDetailFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

const text = (el) => el.textContent.replace(/ /g, " ");
const frame = (props = {}) => (
  <CardDetailFrame cardPublicId={PUB} tab="invoices" year={2026} month={11} navigate={vi.fn()} isMobile={false} organizationId={ORG}
    onReconcileInvoice={vi.fn()} onNewItem={vi.fn()} onNewCardRefund={vi.fn()} {...props} />
);

describe("Cartões x painel oficial de Nova transação (A2)", () => {
  it("salvar no painel (token muda) recarrega fatura e histórico do cartão e o total novo aparece", async () => {
    let total = 1638.25;
    http = installHttp(routesFor({ extra: [{ method: "GET", match: /\/invoices\/2026\/11$/, reply: () => ok(invoiceWire({ total_amount: money(total) })) }] }));
    const view = render(frame({ transactionsRefreshToken: 0 }));
    expect(text(await screen.findByTestId("invoice-total"))).toBe("R$ 1.638,25");
    await waitFor(() => expect(screen.getByTestId("metric-limit")).toBeTruthy());
    const invoiceCalls = http.count(/\/invoices\/2026\/11$/);
    const historyCalls = http.count(/\/invoices\/history$/);
    total = 1700;
    view.rerender(frame({ transactionsRefreshToken: 1 }));
    await waitFor(() => expect(text(screen.getByTestId("invoice-total"))).toBe("R$ 1.700,00"));
    expect(http.count(/\/invoices\/2026\/11$/)).toBeGreaterThan(invoiceCalls);
    expect(http.count(/\/invoices\/history$/)).toBeGreaterThan(historyCalls);
  });

  it("o token inicial não dispara recarga extra", async () => {
    http = installHttp(routesFor());
    render(frame({ transactionsRefreshToken: 3 }));
    await screen.findByTestId("invoice-total");
    await waitFor(() => expect(screen.getByTestId("metric-limit")).toBeTruthy());
    expect(http.count(/\/invoices\/2026\/11$/)).toBe(1);
  });

  it("uma mutação do cartão (marcar como paga) avisa a tela Transações pelo onTransactionsInvalidate", async () => {
    let paid = false;
    http = installHttp(routesFor({ invoice: invoiceWire({ status: "open", closing_date: "2026-11-25", due_date: "2026-12-02" }), extra: [
      { method: "PATCH", match: /\/mark-paid$/, reply: () => { paid = true; return ok({ card_id: 1, year: 2026, month: 11, status: "paid", paid_date: "2026-11-27", paid_account_id: "acc-1" }); } },
      { method: "GET", match: /\/invoices\/2026\/11$/, reply: () => ok(invoiceWire(paid ? { status: "paid", closing_date: "2026-10-30", due_date: "2026-11-07", paid_date: "2026-11-07" } : { status: "open", closing_date: "2026-11-25", due_date: "2026-12-02" })) },
    ] }));
    const onTransactionsInvalidate = vi.fn();
    render(frame({ onTransactionsInvalidate }));
    const p = await screen.findByTestId("invoice-panel");
    fireEvent.click(await within(p).findByRole("button", { name: "Marcar como paga" }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Marcar como paga" }).disabled).toBe(false));
    expect(onTransactionsInvalidate).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Marcar como paga" }));
    await screen.findByText("Fatura de novembro do Principal marcada como paga");
    expect(onTransactionsInvalidate).toHaveBeenCalled();
  });
});

describe("Desfazer sem cronômetro: sai ao trocar de rota (N38)", () => {
  async function markPaidNotice() {
    let paid = false;
    http = installHttp(routesFor({ invoice: invoiceWire({ status: "open", closing_date: "2026-11-25", due_date: "2026-12-02" }), extra: [
      { method: "PATCH", match: /\/mark-paid$/, reply: () => { paid = true; return ok({ card_id: 1, year: 2026, month: 11, status: "paid", paid_date: "2026-11-27", paid_account_id: "acc-1" }); } },
      { method: "GET", match: /\/invoices\/2026\/11$/, reply: () => ok(invoiceWire(paid ? { status: "paid", closing_date: "2026-10-30", due_date: "2026-11-07", paid_date: "2026-11-07" } : { status: "open", closing_date: "2026-11-25", due_date: "2026-12-02" })) },
    ] }));
    const view = render(frame({ search: {} }));
    const p = await screen.findByTestId("invoice-panel");
    fireEvent.click(await within(p).findByRole("button", { name: "Marcar como paga" }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Marcar como paga" }).disabled).toBe(false));
    fireEvent.click(within(dialog).getByRole("button", { name: "Marcar como paga" }));
    await screen.findByText("Fatura de novembro do Principal marcada como paga");
    return view;
  }

  it("trocar de fatura (a rota muda) tira o aviso com o Desfazer", async () => {
    const view = await markPaidNotice();
    view.rerender(frame({ search: {}, month: 10 }));
    await waitFor(() => expect(screen.queryByText("Fatura de novembro do Principal marcada como paga")).toBeNull());
  });

  it("trocar de aba tira o aviso", async () => {
    const view = await markPaidNotice();
    view.rerender(frame({ search: {}, tab: "commitments" }));
    await waitFor(() => expect(screen.queryByText("Fatura de novembro do Principal marcada como paga")).toBeNull());
  });

  it("mudar só os filtros da URL (search) não tira o aviso: o filtro é a própria ação que avisa", async () => {
    const view = await markPaidNotice();
    view.rerender(frame({ search: { fc_cat: "cat-food" } }));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByText("Fatura de novembro do Principal marcada como paga")).toBeTruthy();
  });
});
