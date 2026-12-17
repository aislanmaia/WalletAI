/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { HttpResponse, http } from "msw";
import { DashboardPage } from "../DashboardPage.jsx";
import { readShape, writeShape } from "../../features/dashboard/dashboardShape.js";
import { createCreditCardForUi } from "../../data/creditCardsAdapter.js";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { FAKE_TODAY, FIXTURE_ORG_ID, money, overviewApi } from "../../../test/fakeOverviewApi.js";
import { dueItem } from "../../../test/fakeOverviewScreenA.js";
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";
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
  vi.setSystemTime(deviceAheadOfOrg(FAKE_TODAY));
  localStorage.clear();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

// `invoices_due` do `GET /v1/overview` (o estado do card vem do servidor: no_card, none_due, has_due, partial).
const due = (id, name, amount) => dueItem({ card_id: id, public_id: `00000000-0000-4000-8000-00000000000${id}`, card_description: name, last4: `48${id}1`, invoice_month: "2026-12", due_date: "2026-12-25", closing_date: "2026-12-10", amount: money(amount) });
const failedCard = (id, name) => ({ card_id: id, card_description: name, brand: "Visa", last4: `48${id}1`, color: "#2563EB" });
const block = (state, over = {}) => ({ state, card_count: 0, failed_card_count: 0, items: [], total_due_by_currency: [], failed_cards: [], ...over });
const noCard = () => block("no_card");
const noneDue = (n) => block("none_due", { card_count: n });
const hasDue = (...items) => block("has_due", { card_count: items.length, items, total_due_by_currency: [money(items.reduce((t, i) => t + Number(i.amount.amount), 0))] });
const partial = (failed, ...items) => block("partial", { card_count: items.length + failed.length, failed_card_count: failed.length, items, failed_cards: failed, total_due_by_currency: [money(items.reduce((t, i) => t + Number(i.amount.amount), 0))] });

/** `invoices_due`: o bloco que o servidor devolve; `sectionErrors`: seções que falham (`{ invoices_due: "all_cards_failed" }`). */
function serve({ invoices, sectionErrors = {} } = {}) {
  api = overviewApi({ overview: invoices ? { invoices_due: invoices } : {}, sectionErrors });
  server.resetHandlers(...api.handlers);
}

function mount({ isMobile = false, onNav = vi.fn() } = {}) {
  render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage onNav={onNav} stateCtrl={{ mounted: true, isMobile }} dataMode="live" organizationId={FIXTURE_ORG_ID} onNewTx={vi.fn()} />
    </FinclaPageContext.Provider>,
  );
  return onNav;
}
const inCard = () => within(screen.getByTestId("invoices-card"));
const ready = () => screen.findByTestId("invoices-card");

describe("Card Faturas dos cartões sempre presente", () => {
  it("org sem nenhum cartão no computador: convite da prancha, botão sozinho de 40 px que abre /cards?new=card", async () => {
    serve({ invoices: noCard() });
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
    serve({ invoices: noCard() });
    mount({ isMobile: true });
    await ready();
    expect(inCard().getByText("Nenhum cartão cadastrado")).toBeInTheDocument();
    expect(inCard().getByText("Veja faturas, vencimentos e limite aqui.")).toBeInTheDocument();
    expect(inCard().getByRole("button", { name: "+ Adicionar cartão" }).style.height).toBe("44px");
  });

  it("tem cartões mas nenhuma fatura a pagar: texto e 'Ver cartões →' (não a mensagem de sem cartão)", async () => {
    serve({ invoices: noneDue(2) });
    const onNav = mount();
    await screen.findByTestId("invoices-none-due");
    expect(inCard().getByText("Nenhuma fatura a pagar agora")).toBeInTheDocument();
    expect(inCard().getByText(/Seus 2 cartões estão em dia\./)).toBeInTheDocument();
    expect(screen.queryByTestId("invoices-no-card")).toBeNull();
    fireEvent.click(inCard().getByRole("button", { name: "Ver cartões →" }));
    expect(onNav).toHaveBeenCalledWith("cards", { path: "/cards" });
  });

  it("um cartão só em dia: a frase vai para o singular", async () => {
    serve({ invoices: noneDue(1) });
    mount();
    await screen.findByTestId("invoices-none-due");
    expect(inCard().getByText(/Seu cartão está em dia\./)).toBeInTheDocument();
  });

  it("a leitura das faturas falha: erro (nunca vazio) e 'Tentar de novo' relê as faturas (com o saldo, que projeta sobre elas) e mostra a fatura", async () => {
    serve({ sectionErrors: { invoices_due: "all_cards_failed" } });
    mount();
    await screen.findByTestId("invoices-error");
    expect(inCard().getByRole("alert")).toHaveTextContent("Não deu para carregar as faturas");
    expect(inCard().getByText("Seus dados estão salvos. Tente de novo em instantes.")).toBeInTheDocument();
    expect(screen.queryByTestId("invoices-no-card")).toBeNull();
    expect(screen.queryByTestId("invoices-none-due")).toBeNull();
    const before = api.calls.overview.length;
    delete api.state.sectionErrors.invoices_due;
    api.state.overview = { invoices_due: hasDue(due(7, "Principal", "1638.25")) };
    fireEvent.click(inCard().getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(inCard().getByRole("tab", { name: /Principal/ })).toHaveTextContent("R$ 1.638,25"));
    expect(api.calls.overview.length).toBeGreaterThan(before);
    expect(api.calls.overview.at(-1).sections).toBe("invoices_due,balance,assessment,alerts");
    expect(screen.queryByTestId("invoices-error")).toBeNull();
  });

  it("a chamada inteira ao servidor falha: o card mostra erro, não 'nenhuma fatura'", async () => {
    serve();
    api.state.fail = 500;
    mount();
    await screen.findByTestId("invoices-error");
    expect(inCard().getByText("Não deu para carregar as faturas")).toBeInTheDocument();
    expect(screen.queryByTestId("invoices-none-due")).toBeNull();
    expect(screen.queryByTestId("invoices-no-card")).toBeNull();
  });

  it("falha parcial: a fatura que veio, o chip tracejado 'não carregou' do outro cartão e, ABAIXO, a faixa com 'Tentar de novo'", async () => {
    serve({ invoices: partial([failedCard(8, "Reserva")], due(7, "Principal", "1638.25")) });
    mount();
    const partialBand = await screen.findByTestId("invoices-partial");
    expect(inCard().getByRole("tab", { name: /Principal/ })).toHaveTextContent("R$ 1.638,25");
    expect(partialBand).toHaveTextContent("1 cartão não carregou. O total pode estar incompleto.");
    const chip = screen.getByTestId("invoices-failed-chip");
    expect(chip).toHaveTextContent("Reserva •• 4881");
    expect(chip).toHaveTextContent("não carregou");
    expect(chip.style.border).toContain("dashed");
    expect(screen.getByTestId("invoice-detail").compareDocumentPosition(partialBand) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    api.state.overview = { invoices_due: hasDue(due(7, "Principal", "1638.25"), due(8, "Reserva", "90.10")) };
    fireEvent.click(within(partialBand).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(inCard().getByRole("tab", { name: /Reserva/ })).toHaveTextContent("R$ 90,10"));
    expect(api.calls.overview.at(-1).sections).toBe("invoices_due,balance,assessment,alerts");
    expect(screen.queryByTestId("invoices-partial")).toBeNull();
  });

  describe("formato guardado (invoiceRows) só em leitura completa", () => {
    const shapeRows = () => readShape(FIXTURE_ORG_ID).invoiceRows;
    const seed = () => writeShape(FIXTURE_ORG_ID, { invoiceRows: 3 });

    it("erro e falha parcial não gravam; a leitura completa grava o número de faturas", async () => {
      seed();
      serve({ sectionErrors: { invoices_due: "all_cards_failed" } });
      mount();
      await screen.findByTestId("invoices-error");
      await new Promise((r) => setTimeout(r, 50));
      expect(shapeRows()).toBe(3);
      cleanup();

      serve({ invoices: partial([failedCard(8, "Reserva")], due(7, "Principal", "1638.25")) });
      mount();
      await screen.findByTestId("invoices-partial");
      await new Promise((r) => setTimeout(r, 50));
      expect(shapeRows()).toBe(3);
      cleanup();

      serve({ invoices: hasDue(due(7, "Principal", "1638.25")) });
      mount();
      await screen.findByRole("tab", { name: /Principal/ });
      await waitFor(() => expect(shapeRows()).toBe(1));
    });
  });

  it("'Tentar de novo' passa pelo esqueleto antes do resultado (o erro antigo não fica na tela)", async () => {
    serve({ sectionErrors: { invoices_due: "all_cards_failed" } });
    mount();
    await screen.findByTestId("invoices-error");
    let release;
    delete api.state.sectionErrors.invoices_due;
    api.state.overview = { invoices_due: hasDue(due(7, "Principal", "90.10")) };
    api.state.gate = new Promise((r) => { release = r; });
    fireEvent.click(inCard().getByRole("button", { name: "Tentar de novo" }));
    await screen.findByTestId("invoices-card-skeleton");
    expect(screen.queryByTestId("invoices-error")).toBeNull();
    release();
    await waitFor(() => expect(inCard().getByRole("tab", { name: /Principal/ })).toHaveTextContent("R$ 90,10"));
    expect(screen.queryByTestId("invoices-card-skeleton")).toBeNull();
  });

  it("carregando: esqueleto do próprio card (com o título), e nenhum estado vazio antes da resposta", async () => {
    let release;
    serve({ invoices: noCard() });
    api.state.gate = new Promise((r) => { release = r; });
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
      serve({ invoices: hasDue(due(7, "Principal", "1638.25")) });
      api.state.gate = new Promise((r) => { release = r; });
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
    serve({ invoices: noCard() });
    mount();
    await screen.findByTestId("invoices-no-card");
    const before = api.calls.overview.length;
    api.state.overview = { invoices_due: noneDue(1) };
    server.use(http.post("*/v1/credit-cards", () => HttpResponse.json({ id: 7, public_id: "00000000-0000-4000-8000-000000000007", description: "Principal", brand: "Visa", last4: "4871", currency: "BRL" }, { status: 201 })));
    await createCreditCardForUi({ organization_id: FIXTURE_ORG_ID, last4: "4871", brand: "Visa", due_day: 10 });
    await waitFor(() => expect(screen.queryByTestId("invoices-no-card")).toBeNull());
    await screen.findByTestId("invoices-none-due");
    expect(api.calls.overview.length).toBeGreaterThan(before);
    expect(screen.queryByTestId("invoices-no-card")).toBeNull();
  });
});
