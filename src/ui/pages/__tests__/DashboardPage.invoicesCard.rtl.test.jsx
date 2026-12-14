/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { HttpResponse, http } from "msw";
import { DashboardPage } from "../DashboardPage.jsx";
import { readShape, writeShape } from "../../features/dashboard/dashboardShape.js";
import { createCreditCardForUi } from "../../data/creditCardsAdapter.js";
import { clearDashboardCache } from "../../features/dashboard/dashboardCache.js";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { FAKE_TODAY, apiAccountBalance, balanceSummary, dashboardApi, defaultSummary } from "../../../test/fakeDashboardApi.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * O card "Faturas dos cartões" está SEMPRE na Visão Geral (ticket 15): sem cartão, sem fatura a pagar, erro e falha
 * parcial têm texto e ação próprios; carregando mostra o esqueleto, nunca um estado vazio. A regra que escolhe o estado
 * está em `invoicesCardState.test.js`; aqui só a ligação com a tela.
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
  vi.setSystemTime(FAKE_TODAY);
  localStorage.clear();
  clearDashboardCache();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const card = (id, name) => ({ id, public_id: `00000000-0000-4000-8000-00000000000${id}`, description: name, brand: "Visa", last4: `48${id}1`, currency: "BRL", credit_limit: { amount: "4000.00", currency: "BRL" }, available_limit: { amount: "2000.00", currency: "BRL" }, limit_usage_percent: 50 });
const invoice = (amount) => ({ month: "2026-04", due_date: "2026-04-25", closing_date: "2026-04-10", status: "closed", is_overdue: false, paid_date: null, total_amount: { amount, currency: "BRL" } });

function serve(overrides = {}) {
  api = dashboardApi({
    summary: { ...defaultSummary(), total_transactions: 3 },
    balanceSummary: balanceSummary(5000),
    accounts: [{ id: "a0", name: "Conta corrente", type: "checking", institution: "Banco", include_in_total: true }],
    alerts: [],
    ...overrides,
  });
  server.resetHandlers(
    http.get("*/v1/balances", () => HttpResponse.json({
      as_of: "2026-04-15T12:00:00",
      total: { amount: "5000", currency: "BRL" },
      accounts: [apiAccountBalance({ id: "a0", name: "Conta corrente", balance: 5000, currency: "BRL" })],
    })),
    ...api.handlers,
  );
}

function mount({ isMobile = false, onNav = vi.fn() } = {}) {
  render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage onNav={onNav} stateCtrl={{ mounted: true, isMobile }} dataMode="live" organizationId="org-faturas" declaredMonthlyIncome={4800} onNewTx={vi.fn()} />
    </FinclaPageContext.Provider>,
  );
  return onNav;
}
const inCard = () => within(screen.getByTestId("invoices-card"));
const ready = () => screen.findByTestId("invoices-card");

describe("Card Faturas dos cartões sempre presente", () => {
  it("org sem nenhum cartão no computador: convite da prancha, botão sozinho de 40 px que abre /cards?new=card", async () => {
    serve({ cards: [] });
    const onNav = mount();
    await ready();
    expect(screen.getByRole("heading", { name: "Faturas dos cartões" })).toBeInTheDocument();
    expect(inCard().getByText("Você ainda não cadastrou cartão de crédito")).toBeInTheDocument();
    expect(inCard().getByText(/Cadastre e veja aqui quanto vem em cada fatura/)).toBeInTheDocument();
    const button = inCard().getByRole("button", { name: "+ Adicionar cartão" });
    expect(button.style.height).toBe("40px");
    expect(within(screen.getByTestId("invoices-no-card")).getAllByRole("button")).toHaveLength(1);
    fireEvent.click(button);
    expect(onNav).toHaveBeenCalledWith("cards", { path: "/cards", newCard: true });
    expect(screen.queryByTestId("invoices-none-due")).toBeNull();
  });

  it("org sem nenhum cartão no celular: título e frase curtos, botão de 44 px", async () => {
    serve({ cards: [] });
    mount({ isMobile: true });
    await ready();
    expect(inCard().getByText("Nenhum cartão cadastrado")).toBeInTheDocument();
    expect(inCard().getByText("Veja faturas, vencimentos e limite aqui.")).toBeInTheDocument();
    expect(inCard().getByRole("button", { name: "+ Adicionar cartão" }).style.height).toBe("44px");
  });

  it("tem cartões mas nenhuma fatura a pagar: texto e 'Ver cartões →' (não a mensagem de sem cartão)", async () => {
    serve({ cards: [card(7, "Principal"), card(8, "Reserva")] });
    const onNav = mount();
    await screen.findByTestId("invoices-none-due");
    expect(inCard().getByText("Nenhuma fatura a pagar agora")).toBeInTheDocument();
    expect(inCard().getByText(/Seus 2 cartões estão em dia\./)).toBeInTheDocument();
    expect(screen.queryByTestId("invoices-no-card")).toBeNull();
    fireEvent.click(inCard().getByRole("button", { name: "Ver cartões →" }));
    expect(onNav).toHaveBeenCalledWith("cards", { path: "/cards" });
  });

  it("um cartão só em dia: a frase vai para o singular", async () => {
    serve({ cards: [card(7, "Principal")] });
    mount();
    await screen.findByTestId("invoices-none-due");
    expect(inCard().getByText(/Seu cartão está em dia\./)).toBeInTheDocument();
  });

  it("a lista de cartões falha: erro (nunca vazio) e 'Tentar de novo' lê de novo e mostra a fatura", async () => {
    serve({ cards: null });
    mount();
    await screen.findByTestId("invoices-error");
    expect(inCard().getByRole("alert")).toHaveTextContent("Não deu para carregar as faturas");
    expect(inCard().getByText("Seus dados estão salvos. Tente de novo em instantes.")).toBeInTheDocument();
    expect(screen.queryByTestId("invoices-no-card")).toBeNull();
    expect(screen.queryByTestId("invoices-none-due")).toBeNull();
    const before = api.calls.cardsList;
    api.state.cards = [card(7, "Principal")];
    api.state.closedInvoices = { 7: { "2026-04": invoice("1638.25") } };
    fireEvent.click(inCard().getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(inCard().getByRole("tab", { name: /Principal/ })).toHaveTextContent("R$ 1.638,25"));
    expect(api.calls.cardsList).toBeGreaterThan(before);
    expect(screen.queryByTestId("invoices-error")).toBeNull();
  });

  it("TODOS os cartões falham na leitura das faturas: erro, não 'nenhuma fatura'", async () => {
    serve({ cards: [card(7, "Principal"), card(8, "Reserva")], failInvoicesFor: ["7", "8"] });
    mount();
    await screen.findByTestId("invoices-error");
    expect(inCard().getByText("Não deu para carregar as faturas")).toBeInTheDocument();
    expect(screen.queryByTestId("invoices-none-due")).toBeNull();
  });

  it("falha parcial: a fatura que veio, o chip tracejado 'não carregou' do outro cartão e, ABAIXO, a faixa com 'Tentar de novo'", async () => {
    serve({ cards: [card(7, "Principal"), card(8, "Reserva")], closedInvoices: { 7: { "2026-04": invoice("1638.25") } }, failInvoicesFor: ["8"] });
    mount();
    const partial = await screen.findByTestId("invoices-partial");
    expect(inCard().getByRole("tab", { name: /Principal/ })).toHaveTextContent("R$ 1.638,25");
    expect(partial).toHaveTextContent("1 cartão não carregou. O total pode estar incompleto.");
    const chip = screen.getByTestId("invoices-failed-chip");
    expect(chip).toHaveTextContent("Reserva •• 4881");
    expect(chip).toHaveTextContent("não carregou");
    expect(chip.style.border).toContain("dashed");
    expect(screen.getByTestId("invoice-detail").compareDocumentPosition(partial) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    api.state.failInvoicesFor = [];
    api.state.closedInvoices = { 7: { "2026-04": invoice("1638.25") }, 8: { "2026-04": invoice("90.10") } };
    fireEvent.click(within(partial).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(inCard().getByRole("tab", { name: /Reserva/ })).toHaveTextContent("R$ 90,10"));
    expect(screen.queryByTestId("invoices-partial")).toBeNull();
  });

  describe("formato guardado (invoiceRows) só em leitura completa", () => {
    const shapeRows = () => readShape("org-faturas").invoiceRows;
    const seed = () => writeShape("org-faturas", { invoiceRows: 3 });

    it("erro e falha parcial não gravam; a leitura completa grava o número de faturas", async () => {
      seed();
      serve({ cards: null });
      mount();
      await screen.findByTestId("invoices-error");
      await new Promise((r) => setTimeout(r, 50));
      expect(shapeRows()).toBe(3);
      cleanup();

      serve({ cards: [card(7, "Principal"), card(8, "Reserva")], failInvoicesFor: ["7", "8"] });
      mount();
      await screen.findByTestId("invoices-error");
      await new Promise((r) => setTimeout(r, 50));
      expect(shapeRows()).toBe(3);
      cleanup();

      serve({ cards: [card(7, "Principal"), card(8, "Reserva")], closedInvoices: { 7: { "2026-04": invoice("1638.25") } }, failInvoicesFor: ["8"] });
      mount();
      await screen.findByTestId("invoices-partial");
      await new Promise((r) => setTimeout(r, 50));
      expect(shapeRows()).toBe(3);
      cleanup();

      serve({ cards: [card(7, "Principal")], closedInvoices: { 7: { "2026-04": invoice("1638.25") } } });
      mount();
      await screen.findByRole("tab", { name: /Principal/ });
      await waitFor(() => expect(shapeRows()).toBe(1));
    });
  });

  it("'Tentar de novo' passa pelo esqueleto antes do resultado (o erro antigo não fica na tela)", async () => {
    serve({ cards: null });
    mount();
    await screen.findByTestId("invoices-error");
    let release;
    api.state.cards = [card(7, "Principal")];
    api.state.closedInvoices = { 7: { "2026-04": invoice("90.10") } };
    api.state.gates = { cards: new Promise((r) => { release = r; }) };
    fireEvent.click(inCard().getByRole("button", { name: "Tentar de novo" }));
    await screen.findByTestId("invoices-card-skeleton");
    expect(screen.queryByTestId("invoices-error")).toBeNull();
    release();
    await waitFor(() => expect(inCard().getByRole("tab", { name: /Principal/ })).toHaveTextContent("R$ 90,10"));
    expect(screen.queryByTestId("invoices-card-skeleton")).toBeNull();
  });

  it("carregando: esqueleto do próprio card (com o título), e nenhum estado vazio antes da resposta", async () => {
    let release;
    serve({ cards: [], gates: { cards: new Promise((r) => { release = r; }) } });
    mount();
    const skeleton = await screen.findByTestId("invoices-card-skeleton");
    expect(within(skeleton).getByRole("heading", { name: "Faturas dos cartões" })).toBeInTheDocument();
    expect(screen.queryByTestId("invoices-no-card")).toBeNull();
    expect(screen.queryByTestId("invoices-none-due")).toBeNull();
    expect(screen.queryByTestId("invoices-error")).toBeNull();
    release();
    await screen.findByTestId("invoices-no-card");
    expect(screen.queryByTestId("invoices-card-skeleton")).toBeNull();
  });

  // QA4 BUG-02: the skeleton's (invisible) placeholder text used the real invite wording, so any reader of the DOM
  // (text search, QA sampling, screen-copy) saw "no card" for the whole loading time after a card was created.
  for (const isMobile of [false, true]) {
    it(`carregando (${isMobile ? "celular" : "computador"}): o esqueleto não carrega o texto do convite 'sem cartão' nem do 'em dia'`, async () => {
      let release;
      serve({ cards: [card(7, "Principal")], gates: { cards: new Promise((r) => { release = r; }) } });
      mount({ isMobile });
      const skeleton = await screen.findByTestId("invoices-card-skeleton");
      expect(skeleton.textContent).not.toMatch(/n[aã]o cadastrou|Nenhum cart[aã]o cadastrado|cadastre e veja|Veja faturas/i);
      release();
      await waitFor(() => expect(screen.queryByTestId("invoices-card-skeleton")).toBeNull());
    });
  }

  // QA4 BUG-02 (R02): the card can be created from anywhere (Nova Transação quick-add, Cartões, onboarding) while
  // the Visão Geral stays mounted underneath with its stored "0 cards" read. Any creation must drop that read and
  // make the mounted card read again; the invite never stays (nor comes back) after a card exists.
  it("cartão criado por qualquer caminho com a Visão Geral montada: o convite 'sem cartão' sai e não volta", async () => {
    serve({ cards: [] });
    mount();
    await screen.findByTestId("invoices-no-card");
    api.state.cards = [card(7, "Principal")];
    api.state.closedInvoices = {};
    server.use(http.post("*/v1/credit-cards", () => HttpResponse.json(card(7, "Principal"), { status: 201 })));
    await createCreditCardForUi({ organization_id: "org-faturas", last4: "4871", brand: "Visa", due_day: 10 });
    await waitFor(() => expect(screen.queryByTestId("invoices-no-card")).toBeNull());
    await screen.findByTestId("invoices-none-due");
    expect(screen.queryByTestId("invoices-no-card")).toBeNull();
  });
});
