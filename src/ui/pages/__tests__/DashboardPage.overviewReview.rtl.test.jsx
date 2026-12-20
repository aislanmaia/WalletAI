/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { FAKE_TODAY, FIXTURE_ORG_ID, alertItem, invoiceItem, money, overviewApi, overviewResponse } from "../../../test/fakeOverviewApi.js";
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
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

/**
 * Achados da revisão da Visão Geral (web): cada teste nasce de um defeito achado por quem revisou e prende o conserto.
 * Relógio: 15/12/2026.
 */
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

function serve(options) {
  api = overviewApi(options);
  server.resetHandlers(...api.handlers);
  return api;
}

async function renderDash() {
  render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: false }} dataMode="live" organizationId={FIXTURE_ORG_ID} onNewTx={vi.fn()} />
    </FinclaPageContext.Provider>,
  );
  await screen.findByTestId("alerts-card");
}

describe("achado 2: pagar a fatura que vence hoje não apaga a fatura vencida mais antiga do mesmo cartão", () => {
  const dec = { amount: money(900), due_date: "2026-12-15", days_until_due: 0, invoice_month: "2026-12" };
  const nov = { amount: money(400), due_date: "2026-11-10", days_until_due: -35, invoice_month: "2026-11", status: "closed", is_overdue: true, overdue: true };
  const alertFor = (inv, id) => {
    const a = alertItem({}, overviewResponse().alerts.items[0]);
    return { ...a, id, invoice: { ...a.invoice, ...inv } };
  };
  function respond() {
    const paid = api.calls.markPaid.length - api.calls.unmarkPaid.length > 0;
    return overviewResponse({
      assessment: paid
        ? {}
        : { situation: { code: "invoice_due_today", level: "urgent", figures: { card_id: 7, public_id: invoiceItem().public_id, card_description: "Principal", brand: "Visa", last4: "4821", short_name_needs_last4: false, invoice_month: "2026-12", amount: money(900), invoice_status: "closed", can_mark_paid: true } }, status: "needs_attention", verdict: "attention" },
      // O servidor mostra uma fatura por cartão: a vencida mais antiga.
      invoices_due: { items: [invoiceItem(nov)], total_due_by_currency: [money(400)] },
      alerts: { items: [alertFor(nov, "invoice-nov"), ...(paid ? [] : [alertFor(dec, "invoice-dec")])] },
    });
  }

  it("a vencida continua no card de faturas e no aviso, antes e depois de o servidor reler", async () => {
    serve({ respond });
    await renderDash();
    const card = () => screen.getByTestId("invoices-card");
    expect(within(card()).getByRole("button", { name: "Marcar como paga" })).toBeTruthy();
    fireEvent.click(screen.getByTestId("overview-statement-action"));
    await waitFor(() => expect(api.calls.markPaid).toEqual([{ cardId: "7", year: "2026", month: "12" }]));
    await waitFor(() => expect(api.calls.overview.length).toBeGreaterThan(1));
    await new Promise((r) => setTimeout(r, 50));
    // A fatura de novembro segue à vista, ainda a pagar.
    expect(within(card()).getByRole("button", { name: "Marcar como paga" })).toBeTruthy();
    expect(within(card()).queryByRole("button", { name: "Desfazer pagamento" })).toBeNull();
    fireEvent.click(screen.getByTestId("alerts-card"));
    const drawer = await screen.findByTestId("alerts-drawer");
    expect(within(drawer).getAllByTestId("alerts-row").filter((r) => r.textContent.includes("Fatura do Principal"))).toHaveLength(1);
  });

  it("pagar pelo topo tem 'Desfazer' visível mesmo com o card mostrando a vencida; desfazer chama a API e a fatura volta", async () => {
    serve({ respond });
    await renderDash();
    fireEvent.click(screen.getByTestId("overview-statement-action"));
    const undo = await screen.findByRole("button", { name: "Desfazer" });
    expect(screen.getByText(/marcada como paga/)).toBeTruthy();
    fireEvent.click(undo);
    await waitFor(() => expect(api.calls.unmarkPaid).toEqual([{ cardId: "7", year: "2026", month: "12" }]));
    // A fatura de hoje volta a pagar: a frase "vence hoje" reaparece e o aviso some.
    await waitFor(() => expect(screen.getByTestId("overview-statement-action")).toHaveTextContent("Marcar como paga"));
    expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull();
  });
});

describe("achado 3: 'Tentar de novo' relê também as seções que dependem da que falhou", () => {
  const sentence = () => screen.queryByTestId("overview-statement")?.textContent ?? "";
  const retryOf = (text) => fireEvent.click(within(screen.getByText(text).closest('[data-testid="section-error"]')).getByRole("button", { name: "Tentar de novo" }));

  it("saldo falha: o humor e a frase (que leem o saldo por dentro) voltam junto com ele", async () => {
    serve({ propagate: true, sectionErrors: { balance: "input_unavailable" } });
    await renderDash();
    await screen.findByText("Não foi possível carregar o saldo.");
    expect(sentence()).not.toContain("Lazer e entretenimento");
    delete api.state.sectionErrors.balance;
    retryOf("Não foi possível carregar o saldo.");
    await waitFor(() => expect(sentence()).toContain("Lazer e entretenimento"));
    const asked = api.calls.overview.at(-1).sections.split(",");
    expect(asked).toEqual(expect.arrayContaining(["balance", "assessment"]));
  });

  it("faturas falham: o aviso da fatura e a frase 'vence hoje' voltam", async () => {
    const due = { amount: money(900), due_date: "2026-12-15", days_until_due: 0, invoice_month: "2026-12" };
    serve({ propagate: true, sectionErrors: { invoices_due: "input_unavailable" } });
    api.state.overview = {
      assessment: { situation: { code: "invoice_due_today", level: "urgent", figures: { card_id: 7, public_id: invoiceItem().public_id, card_description: "Principal", brand: "Visa", last4: "4821", short_name_needs_last4: false, invoice_month: "2026-12", amount: money(900), invoice_status: "closed", can_mark_paid: true } }, status: "needs_attention", verdict: "attention" },
      invoices_due: { items: [invoiceItem(due)] },
    };
    await renderDash();
    await screen.findByText("Não deu para carregar as faturas");
    expect(screen.queryByTestId("overview-statement-action")).toBeNull();
    delete api.state.sectionErrors.invoices_due;
    fireEvent.click(within(screen.getByTestId("invoices-error")).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.getByTestId("overview-statement-action")).toHaveTextContent("Marcar como paga"));
    const asked = api.calls.overview.at(-1).sections.split(",");
    expect(asked).toEqual(expect.arrayContaining(["invoices_due", "balance", "assessment", "alerts"]));
  });
});

describe("achado 4: a seção do ritmo da renda (pace) que falha mostra o erro dela, com a nova tentativa própria", () => {
  it("o erro aparece no lugar da barra de renda; 'Tentar de novo' pede o pace e a marca volta", async () => {
    serve({ sectionErrors: { pace: "piece_failed" } });
    await renderDash();
    const text = await screen.findByText("Não foi possível carregar o ritmo da renda.");
    expect(screen.queryByTestId("overview-income-mark")).toBeNull();
    delete api.state.sectionErrors.pace;
    fireEvent.click(within(text.closest('[data-testid="section-error"]')).getByRole("button", { name: "Tentar de novo" }));
    await screen.findByTestId("overview-income-mark");
    expect(api.calls.overview.at(-1).sections.split(",")).toEqual(expect.arrayContaining(["pace"]));
    expect(screen.queryByText("Não foi possível carregar o ritmo da renda.")).toBeNull();
  });
});

describe("rodada 2: o aviso 'marcada como paga' e o desfazer", () => {
  const dec = { amount: money(900), due_date: "2026-12-15", days_until_due: 0, invoice_month: "2026-12", status: "closed" };
  const fig = { card_id: 7, public_id: invoiceItem().public_id, card_description: "Principal", brand: "Visa", last4: "4821", short_name_needs_last4: false, invoice_month: "2026-12", amount: money(900), invoice_status: "closed", can_mark_paid: true };
  const respond = () => {
    const paid = api.calls.markPaid.length - api.calls.unmarkPaid.filter((_, i) => !api.state.failUnmark || i >= 99).length > 0;
    return overviewResponse({
      assessment: paid ? {} : { situation: { code: "invoice_due_today", level: "urgent", figures: fig }, status: "needs_attention", verdict: "attention" },
      invoices_due: paid ? { items: [], total_due_by_currency: [] } : { items: [invoiceItem(dec)], total_due_by_currency: [money(900)] },
    });
  };

  it("desfazer pelo CARD fecha o aviso do topo e não manda um segundo unmark", async () => {
    serve({ respond });
    await renderDash();
    fireEvent.click(await screen.findByTestId("overview-statement-action"));
    await screen.findByRole("button", { name: "Desfazer" });
    fireEvent.click(await within(screen.getByTestId("invoices-card")).findByRole("button", { name: "Desfazer pagamento" }));
    await waitFor(() => expect(api.calls.unmarkPaid).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull());
    expect(api.calls.unmarkPaid).toHaveLength(1);
    expect(api.calls.markPaid).toHaveLength(1);
  });

  it("o unmark falha: o aviso continua, com o erro, e um novo 'Desfazer' tenta de novo até a API confirmar", async () => {
    serve({ respond, failUnmark: true });
    await renderDash();
    fireEvent.click(await screen.findByTestId("overview-statement-action"));
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(screen.getAllByText(/Não foi possível desfazer/).length).toBeGreaterThan(0));
    expect(screen.getByRole("button", { name: "Desfazer" })).toBeTruthy();
    api.state.failUnmark = false;
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull());
    expect(api.calls.unmarkPaid).toHaveLength(2);
  });
});
