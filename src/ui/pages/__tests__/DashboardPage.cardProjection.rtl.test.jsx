/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { FAKE_TODAY, FIXTURE_ORG_ID, money, overviewApi, overviewResponse } from "../../../test/fakeOverviewApi.js";
import { balanceOf, dueItem } from "../../../test/fakeOverviewScreenA.js";
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * Projeção do saldo depois de pagar o cartão (decisão do Owner, 29/11): Saldo total − faturas não pagas, da mesma
 * fonte das faturas. Saldo 5.000; fatura de 1.638,25 → projeção R$ 3.362 (inteiro).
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
const CLOSED = "1638.25";

const dueOf = (id, amount, currency = "BRL", over = {}) => dueItem({ card_id: id, public_id: `00000000-0000-4000-8000-00000000000${id}`, card_description: id === 7 ? "Principal" : "Outro", last4: `48${id}1`, currency, amount: money(amount, currency), invoice_month: "2026-12", due_date: "2026-12-25", closing_date: "2026-12-10", ...over });
const hasDue = (...items) => ({ state: "has_due", card_count: items.length, failed_card_count: 0, items, failed_cards: [], total_due_by_currency: items.map((i) => i.amount) });
/** A projeção (`balance.after_unpaid_invoices`) é conta do SERVIDOR: saldo - faturas não pagas; aqui o teste só entrega o resultado. */
const projectionOf = (total, due) => ({ amount: money(total - due), invoices_total: money(due) });
const balanceWith = (total, after, over = {}) => balanceOf({ total, opening: 4000, accounts: [{ account_id: "a0", name: "Conta corrente", institution: "Banco", balance: total }], over: { after_unpaid_invoices: after, ...over } });
const unpaidBody = (over = {}) => overviewResponse({ balance: balanceWith(BEFORE, projectionOf(BEFORE, Number(CLOSED))), invoices_due: hasDue(dueOf(7, CLOSED)), totals: { result: money(600) }, ...over });

const paidNow = () => api.calls.markPaid.length - api.calls.unmarkPaid.length > 0;

/** Sem argumento: a fatura de 1.638,25 a pagar (saldo 5.000 → projeção 3.362); pagar tira a fatura e desconta do saldo. `respond` decide o corpo de cada pedido. */
const defaultRespond = () => paidNow()
  ? overviewResponse({ balance: balanceWith(AFTER_PAY, null), invoices_due: { state: "none_due", card_count: 1, failed_card_count: 0, items: [], failed_cards: [], total_due_by_currency: [] }, alerts: { items: [] } })
  : unpaidBody();
function serve(respond = defaultRespond) {
  api = overviewApi({ respond });
  server.resetHandlers(...api.handlers);
}

function renderBare() {
  return render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: false }} dataMode="live" organizationId={FIXTURE_ORG_ID} onNewTx={vi.fn()} />
    </FinclaPageContext.Provider>,
  );
}

async function renderDash(props = {}) {
  render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: false, ...props }} dataMode="live" organizationId={FIXTURE_ORG_ID} onNewTx={vi.fn()} />
    </FinclaPageContext.Provider>,
  );
  await screen.findByTestId("alerts-card");
  await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 5.000,00"));
}

const norm = (el) => el.textContent.replace(/\s+/g, " ").trim();
const projection = () => screen.queryByTestId("overview-card-projection");
/** Dá tempo de as faturas chegarem antes de afirmar que a projeção NÃO existe. */
const settled = async () => { await screen.findByText("Faturas dos cartões").catch(() => {}); await new Promise((r) => setTimeout(r, 600)); };

describe("Projeção após pagar o cartão", () => {
  it("com fatura a pagar: logo abaixo do Saldo total, valor inteiro, e o '?' diz o texto exato com o total a pagar", async () => {
    serve();
    await renderDash();
    await waitFor(() => expect(projection()).not.toBeNull());
    expect(norm(projection())).toBe("Projeção após pagar o cartão: R$ 3.362?");
    const balance = screen.getByTestId("overview-balance-BRL");
    expect(balance.compareDocumentPosition(projection()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(balance.parentElement.nextElementSibling).toBe(projection());
    fireEvent.click(within(projection()).getByRole("button", { name: "O que é a projeção após pagar o cartão" }));
    expect(screen.getByRole("tooltip")).toHaveTextContent("O saldo é o dinheiro que está nas suas contas agora. A projeção desconta as compras no cartão que ainda vão sair da conta quando a fatura for paga (R$ 1.638).");
  });

  it("a linha do começo do período passa a ter resultado e projeção; sem projeção fica o texto de antes", async () => {
    serve();
    await renderDash();
    await waitFor(() => expect(screen.getByTestId("overview-opening-balance")).toHaveTextContent("O período começou com R$ 4.000 · resultado +R$ 600 · projeção R$ 3.362"));
  });

  it("sem fatura: nada de projeção, e a linha do começo do período é a de sempre", async () => {
    serve(() => overviewResponse({ balance: balanceWith(BEFORE, null), invoices_due: { state: "no_card", card_count: 0, failed_card_count: 0, items: [], failed_cards: [], total_due_by_currency: [] }, alerts: { items: [] } }));
    await renderDash();
    await settled();
    expect(projection()).toBeNull();
    await waitFor(() => expect(screen.getByTestId("overview-opening-balance")).toHaveTextContent("O período começou com saldo de R$ 4.000,00"));
  });

  // REGRA NO SERVIDOR: `balance.after_unpaid_invoices` vem nulo quando o valor de uma fatura é desconhecido, quando as
  // faturas estão em duas moedas ou quando um cartão não pôde ser lido. A tela só precisa NÃO inventar a linha nem zero.
  it("o servidor não devolve a projeção (valor da fatura desconhecido, duas moedas ou cartão não lido): nada de projeção, nunca zero", async () => {
    serve(() => unpaidBody({ balance: balanceWith(BEFORE, null) }));
    await renderDash();
    await settled();
    expect(projection()).toBeNull();
    expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 5.000,00");
    expect(document.body.textContent).not.toContain("Projeção após pagar o cartão: R$ 0");
  });

  it("duas moedas nas faturas: as duas faturas aparecem e não há projeção", async () => {
    serve(() => overviewResponse({
      balance: balanceWith(BEFORE, null),
      invoices_due: hasDue(dueOf(7, CLOSED), dueOf(8, "90.00", "USD", { card_description: "Dólar", last4: "4881" })),
    }));
    await renderDash();
    await waitFor(() => expect(screen.getAllByRole("tab").length).toBeGreaterThanOrEqual(2));
    expect(projection()).toBeNull();
  });

  it("pagar tira a projeção (nada mais a pagar) e desfazer a traz de volta, sem recarregar", async () => {
    serve();
    await renderDash();
    await waitFor(() => expect(projection()).not.toBeNull());
    fireEvent.click(within(screen.getByTestId("invoices-card")).getByRole("button", { name: "Marcar como paga" }));
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 3.361,75"));
    expect(projection()).toBeNull();
    fireEvent.click(await within(screen.getByTestId("invoices-card")).findByRole("button", { name: "Desfazer pagamento" }));
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 5.000,00"));
    await waitFor(() => expect(norm(projection())).toBe("Projeção após pagar o cartão: R$ 3.362?"));
  });

  it("um cartão com uma fechada (1.638,25) e uma aberta (500): desconta as duas; pagar a fechada deixa só os 500", async () => {
    // O servidor soma as duas (2.138,25) e, paga a fechada, devolve a aberta (500) na lista e o saldo já descontado.
    serve(() => (paidNow()
      ? overviewResponse({ balance: balanceWith(AFTER_PAY, projectionOf(AFTER_PAY, 500)), invoices_due: hasDue(dueOf(7, "500.00", "BRL", { status: "open", invoice_month: "2027-01", due_date: "2027-01-10", closing_date: "2027-01-01" })), alerts: { items: [] } })
      : unpaidBody({ balance: balanceWith(BEFORE, projectionOf(BEFORE, 2138.25)) })));
    await renderDash();
    await waitFor(() => expect(norm(projection())).toBe("Projeção após pagar o cartão: R$ 2.862?"));
    const tip = async () => { const b = within(projection()).getByRole("button", { name: "O que é a projeção após pagar o cartão" }); fireEvent.click(b); const t = (await screen.findByRole("tooltip")).textContent; fireEvent.click(b); return t; };
    expect(await tip()).toContain("(R$ 2.138)");
    fireEvent.click(within(screen.getByTestId("invoices-card")).getByRole("button", { name: "Marcar como paga" }));
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 3.361,75"));
    await waitFor(async () => expect(await tip()).toContain("(R$ 500)"));
    expect(norm(projection())).toBe("Projeção após pagar o cartão: R$ 2.862?");
  });

  it("um cartão que não pôde ser lido (falha parcial): a projeção fica desconhecida e a linha não aparece", async () => {
    serve(() => overviewResponse({
      balance: balanceWith(BEFORE, null),
      invoices_due: { state: "partial", card_count: 2, failed_card_count: 1, items: [dueOf(7, CLOSED)], failed_cards: [{ card_id: 8, card_description: "Outro", brand: "Visa", last4: "4881", color: "#2563EB" }], total_due_by_currency: [money(CLOSED)] },
    }));
    await renderDash();
    await screen.findByTestId("invoices-partial");
    await new Promise((r) => setTimeout(r, 300));
    expect(projection()).toBeNull();
  }, 20000);

  it("período encerrado: não há projeção (mesmo que a resposta traga o número, a tela não o mostra)", async () => {
    serve((q) => (q.date_start === "2026-11-01"
      ? overviewResponse({ balance: balanceWith(4321, projectionOf(4321, 100)) }, "overview_closed_month")
      : unpaidBody()));
    await renderDash();
    await waitFor(() => expect(projection()).not.toBeNull());
    fireEvent.click(document.querySelector('button[aria-haspopup="dialog"]'));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /Mês passado/ }));
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 4.321,00"));
    expect(api.calls.overview.at(-1)).toMatchObject({ date_start: "2026-11-01", date_end: "2026-11-30" });
    expect(projection()).toBeNull();
  });

  /** A 2ª visita: o saldo chega, mas as faturas falharam (o servidor não projeta); "Tentar de novo" relê só as faturas. */
  const invoicesFailedThenRetried = () => serve((q) => (q.sections === "invoices_due" ? unpaidBody() : overviewResponse({ balance: balanceWith(BEFORE, null), invoices_due: null, section_errors: [{ section: "invoices_due", code: "all_cards_failed", field: null, inputs: [] }] })));
  const visitWithProjection = async () => {
    serve();
    const first = renderBare();
    await waitFor(() => expect(projection()).not.toBeNull());
    await new Promise((r) => setTimeout(r, 100));
    first.unmount(); // o formato guardado (a última visita teve projeção) fica
  };

  it("sem salto: se a última visita teve projeção, o lugar dela fica reservado (invisível) enquanto as faturas são relidas", async () => {
    await visitWithProjection();
    invoicesFailedThenRetried();
    renderBare();
    await screen.findByTestId("overview-balance-BRL");
    await screen.findByTestId("invoices-error");
    expect(projection()).toBeNull();
    expect(screen.queryByTestId("overview-card-projection-placeholder")).toBeNull();
    let release;
    api.state.gate = new Promise((r) => { release = r; });
    fireEvent.click(within(screen.getByTestId("invoices-card")).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.getByTestId("overview-card-projection-placeholder")).toHaveStyle({ visibility: "hidden" }));
    expect(projection()).toBeNull();
    release();
    await waitFor(() => expect(screen.queryByTestId("invoices-card-skeleton")).toBeNull());
  }, 30000);

  // REGRESSION: "Tentar de novo" das faturas pede SÓ `invoices_due` e junta só essa chave; a projeção vive em
  // `balance.after_unpaid_invoices` (seção `balance`, que não é relida). Antes a projeção voltava junto com as faturas,
  // porque era calculada no cliente sobre elas. Agora, com a projeção nula na resposta inicial, ela só volta numa recarga completa.
  it.fails("REGRESSION: depois de 'Tentar de novo' das faturas a projeção volta, no mesmo lugar reservado", async () => {
    await visitWithProjection();
    invoicesFailedThenRetried();
    renderBare();
    await screen.findByTestId("invoices-error");
    let release;
    api.state.gate = new Promise((r) => { release = r; });
    fireEvent.click(within(screen.getByTestId("invoices-card")).getByRole("button", { name: "Tentar de novo" }));
    const slot = await screen.findByTestId("overview-card-projection-placeholder");
    release();
    await waitFor(() => expect(projection()).not.toBeNull(), { timeout: 2000 });
    expect(slot).toBe(projection());
  }, 30000);

  it("sem salto: visita sem projeção (sem cartão) grava que não houve; a seguinte não reserva nada", async () => {
    serve(() => overviewResponse({ balance: balanceWith(BEFORE, null), invoices_due: { state: "no_card", card_count: 0, failed_card_count: 0, items: [], failed_cards: [], total_due_by_currency: [] }, alerts: { items: [] } }));
    await renderDash();
    await settled();
    expect(projection()).toBeNull();
    cleanup();
    invoicesFailedThenRetried();
    renderBare();
    await screen.findByTestId("invoices-error");
    api.state.gate = new Promise(() => {});
    fireEvent.click(within(screen.getByTestId("invoices-card")).getByRole("button", { name: "Tentar de novo" }));
    await screen.findByTestId("invoices-card-skeleton");
    expect(screen.queryByTestId("overview-card-projection-placeholder")).toBeNull();
  }, 30000);
});
