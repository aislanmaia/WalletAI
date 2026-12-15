/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { delay, http, HttpResponse } from "msw";
import { DashboardPage } from "../DashboardPage.jsx";
import { BALANCE_TONES, RHYTHM_COLORS } from "../../features/dashboard/overviewTones.js";
import { T } from "../../tokens";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import {
  FAKE_TODAY,
  apiAccountBalance,
  apiBudgetNearLimit,
  balanceSummary,
  dashboardApi,
  defaultSummary,
} from "../../../test/fakeDashboardApi.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";

/**
 * Card principal e topo da Visão Geral (#369), com a API dublada pela rede (MSW) e o hook de
 * dados REAL. Relógio (só `Date`): 15/04/2026 10:00 — mês de 30 dias, dia 15, ou seja,
 * metade do mês: com renda de R$ 4.800 o previsto até hoje é R$ 2.400.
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

const RENDA = 4800;
const PREVISTO_HOJE = 2400;

/** Resumo do período já com o gasto escolhido (a conta do ritmo parte dele). */
const summaryWith = ({ income = 1000, expenses = 400 } = {}) => ({
  ...defaultSummary(),
  total_income: income,
  total_expenses: expenses,
  balance: income - expenses,
  total_transactions: 3,
});

/** Contas do card: `[nome, saldo, moeda?]` — a lista por conta (`GET /balances`) e os metadados (`GET /accounts`). */
function accountsFor(list) {
  return {
    orgBalances: {
      as_of: "2026-04-15T12:00:00",
      total: { amount: String(list.reduce((s, [, b]) => s + b, 0)), currency: "BRL" },
      accounts: list.map(([name, balance, currency = "BRL"], i) =>
        apiAccountBalance({ id: `a${i}`, name, balance, currency }),
      ),
    },
    accounts: list.map(([name], i) => ({ id: `a${i}`, name, type: "checking", institution: "Banco Principal", include_in_total: true })),
  };
}

function serve(overrides = {}) {
  api = dashboardApi({
    summary: summaryWith(),
    balanceSummary: balanceSummary(5000),
    ...accountsFor([["Conta corrente", 4000], ["Poupança", 1000]]),
    ...overrides,
  });
  server.resetHandlers(...api.handlers);
  return api;
}

const onNav = vi.fn();
const onNewTx = vi.fn();
const baseProps = {
  onNav,
  stateCtrl: { mounted: true, isMobile: false },
  dataMode: "live",
  organizationId: "org-overview",
  declaredMonthlyIncome: RENDA,
  onNewTx,
};

async function renderDash(props = {}, user = { first_name: "Rafael" }) {
  const view = render(
    <FinclaPageContext.Provider value={{ pages: {}, user }}>
      <DashboardPage {...baseProps} {...props} />
    </FinclaPageContext.Provider>,
  );
  // O card só tem o saldo quando a lista por conta chegou.
  await waitFor(() => {
    expect(screen.queryByTestId("overview-accounts") ?? screen.queryByTestId("overview-balance-BRL")).toBeTruthy();
    expect(screen.queryByText("Carregando resumo…")).toBeNull();
  });
  await waitFor(() => expect(api.calls.alerts.length).toBeGreaterThan(0));
  // Deixa os sinais de hoje (fatura, receita) assentarem.
  await new Promise((r) => setTimeout(r, 30));
  return view;
}

beforeEach(() => {
  onNav.mockClear();
  onNewTx.mockClear();
});

/** O navegador normaliza cores (#hex → rgb): compara o que o elemento guarda com o que o mesmo estilo gera. */
const asStored = (prop, value) => {
  const probe = document.createElement("div");
  probe.style[prop] = value;
  return probe.style[prop];
};
const gradientOf = (tone) => `radial-gradient(120% 160% at 0% 0%, ${BALANCE_TONES[tone].gradient} 0%, ${T.surface} 55%)`;
/** Cor de verdade do card (degradê do tom do saldo) e da barra (tom do ritmo), não só o `data-tone`. */
function expectCardPaint(tone) {
  expect(card()).toHaveAttribute("data-tone", tone);
  const expected = tone === "neutral" ? T.surface : gradientOf(tone);
  expect(card().style.background).toBe(asStored("background", expected));
  for (const other of ["red", "amber", "green"].filter((t) => t !== tone)) {
    expect(card().style.background).not.toBe(asStored("background", gradientOf(other)));
  }
}
function expectBarPaint(tone) {
  const fill = screen.getByTestId("overview-income-fill");
  expect(fill).toHaveAttribute("data-tone", tone);
  expect(fill.style.background).toBe(asStored("background", RHYTHM_COLORS[tone]));
}

const card = () => screen.getByTestId("dashboard-main-card");
const statement = () => screen.getByTestId("overview-statement");
const stmtText = () => statement().textContent.replace(/\s+/g, " ").trim();

describe("topo da Visão Geral — saudação e frase do estado", () => {
  it("a saudação, com o nome da pessoa, ocupa o lugar do título 'Visão Geral', com 'Início' pequeno acima", async () => {
    serve();
    await renderDash();
    expect(screen.getByTestId("overview-greeting").textContent).toBe("Bom dia,");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Bom dia, Rafael");
    expect(screen.getByText("Início")).toBeInTheDocument();
    expect(screen.queryByText("Visão")).toBeNull();
  });

  it("1 · conta negativa sem receita no mês: frase de urgência e botão Registrar receita", async () => {
    serve({
      summary: summaryWith({ income: 0, expenses: 512.4 }),
      ...accountsFor([["Conta corrente", -2385.29], ["Poupança", 380]]),
    });
    await renderDash();
    expect(stmtText()).toContain("Sua conta está no vermelho e ainda não entrou receita em abril.");
    expect(within(statement()).getByText("no vermelho").tagName).toBe("B");
    const action = screen.getByTestId("overview-statement-action");
    expect(action).toHaveTextContent("Registrar receita");
    expect(action.tagName).toBe("BUTTON");
    fireEvent.click(action);
    expect(onNewTx).toHaveBeenCalledWith({ tipo: "receita" });
  });

  it("2 · fatura vence hoje: frase com o valor em negrito e botão Marcar como paga, que grava a fatura certa", async () => {
    serve({
      cards: [{ id: 7, description: "Principal", brand: "Visa", last4: "4821", currency: "BRL" }],
      invoices: { 7: { month: "2026-04", due_date: "2026-04-15", status: "closed", total_amount: { amount: "1638.25", currency: "BRL" } } },
    });
    await renderDash();
    await waitFor(() => expect(stmtText()).toContain("A fatura do Principal (R$ 1.638,25) vence hoje."));
    expect(within(statement()).getByText("R$ 1.638,25").tagName).toBe("B");
    const action = screen.getByTestId("overview-statement-action");
    expect(action).toHaveTextContent("Marcar como paga");
    fireEvent.click(action);
    await waitFor(() => expect(api.calls.markPaid).toEqual([{ cardId: "7", year: "2026", month: "4" }]));
  });

  it("2b · fatura FECHADA do mês anterior que vence hoje (não é a 'atual'): a linha dispara e marca a fatura certa", async () => {
    serve({
      cards: [{ id: 7, description: "Principal", currency: "BRL" }],
      invoices: { 7: { month: "2026-04", due_date: "2026-05-05", status: "open", total_amount: { amount: "50.00", currency: "BRL" } } },
      closedInvoices: { 7: { "2026-03": { month: "2026-03", due_date: "2026-04-15", status: "closed", total_amount: { amount: "1638.25", currency: "BRL" } } } },
    });
    await renderDash();
    await waitFor(() => expect(stmtText()).toContain("A fatura do Principal (R$ 1.638,25) vence hoje."));
    fireEvent.click(screen.getByTestId("overview-statement-action"));
    await waitFor(() => expect(api.calls.markPaid).toEqual([{ cardId: "7", year: "2026", month: "3" }]));
  });

  it("2c · fatura fechada do mês corrente que vence hoje também dispara", async () => {
    serve({
      cards: [{ id: 7, description: "Loja", currency: "BRL" }],
      closedInvoices: { 7: { "2026-04": { month: "2026-04", due_date: "2026-04-15", status: "closed", total_amount: { amount: "20.00", currency: "BRL" } } } },
    });
    await renderDash();
    await waitFor(() => expect(stmtText()).toContain("A fatura do Loja (R$ 20,00) vence hoje."));
  });

  it("fatura fechada já paga, ou que vence outro dia, não vira frase", async () => {
    serve({
      cards: [{ id: 7, description: "Principal", currency: "BRL" }],
      closedInvoices: { 7: {
        "2026-03": { month: "2026-03", due_date: "2026-04-15", status: "paid", total_amount: { amount: "10.00", currency: "BRL" } },
        "2026-04": { month: "2026-04", due_date: "2026-04-16", status: "closed", total_amount: { amount: "20.00", currency: "BRL" } },
      } },
    });
    await renderDash();
    expect(screen.queryByText(/vence hoje/)).toBeNull();
  });

  it("fatura ainda aberta que vence hoje não oferece Marcar como paga", async () => {
    serve({
      cards: [{ id: 7, description: "Principal", currency: "BRL" }],
      invoices: { 7: { month: "2026-04", due_date: "2026-04-15", status: "open", total_amount: { amount: "90.00", currency: "BRL" } } },
    });
    await renderDash();
    await waitFor(() => expect(stmtText()).toContain("vence hoje"));
    expect(screen.queryByRole("button", { name: "Marcar como paga" })).toBeNull();
    expect(screen.getByTestId("overview-statement-action")).toHaveTextContent("Ver fatura →");
  });

  it("fatura paga ou que vence outro dia não vira frase", async () => {
    serve({
      cards: [{ id: 7, description: "Principal", currency: "BRL" }, { id: 8, description: "Loja", currency: "BRL" }],
      invoices: {
        7: { month: "2026-04", due_date: "2026-04-15", status: "paid", total_amount: { amount: "10.00", currency: "BRL" } },
        8: { month: "2026-04", due_date: "2026-04-20", status: "closed", total_amount: { amount: "20.00", currency: "BRL" } },
      },
    });
    await renderDash();
    expect(screen.queryByText(/vence hoje/)).toBeNull();
  });

  it("3 · orçamento a 86%: atenção, categoria em negrito e link Ver Lazer → que abre as transações dela (por id, mês inteiro: o mesmo link do aviso)", async () => {
    serve({ alerts: [apiBudgetNearLimit({ name: "Lazer", usage: 86, daysRemaining: 10 })] });
    await renderDash();
    await waitFor(() => expect(stmtText()).toContain("Lazer já usou 86% do orçamento e faltam 10 dias."));
    expect(within(statement()).getByText("Lazer").tagName).toBe("B");
    const action = screen.getByTestId("overview-statement-action");
    expect(action).toHaveTextContent("Ver Lazer →");
    fireEvent.click(action);
    expect(onNav).toHaveBeenCalledWith("transactions", { filterCat: "tag-Lazer", txFrom: "2026-04-01", txTo: "2026-04-30" });
    // A data do pedido de avisos é a LOCAL (não a do `toISOString`).
    expect(api.calls.alerts[0].today).toBe("2026-04-15");
  });

  it("às 22:30 locais o pedido de avisos leva o dia LOCAL (o UTC já seria o dia seguinte)", async () => {
    vi.setSystemTime(deviceAheadOfOrg(new Date(2026, 3, 15, 22, 30, 0)));
    serve({ alerts: [apiBudgetNearLimit({ name: "Lazer", usage: 86, daysRemaining: 10 })] });
    await renderDash();
    expect(screen.getByTestId("overview-greeting").textContent).toBe("Boa noite,");
    expect(api.calls.alerts[0].today).toBe("2026-04-15");
  });

  it("4 · gasto acima do previsto: 'R$ 640 a mais' e link Ver para onde foi →", async () => {
    serve({ summary: summaryWith({ income: 5000, expenses: PREVISTO_HOJE + 640 }) });
    await renderDash();
    expect(stmtText()).toContain("Você gastou R$ 640 a mais que o previsto até hoje.");
    expect(within(statement()).getByText("R$ 640 a mais").tagName).toBe("B");
    fireEvent.click(screen.getByTestId("overview-statement-action"));
    expect(onNav).toHaveBeenCalledWith("transactions", { txFrom: "2026-04-01", txTo: "2026-04-30" });
  });

  it("5 · entrou receita hoje e a conta voltou ao azul: frase boa e link Ver o que entrou →", async () => {
    serve({
      incomeToday: 6500,
      summary: summaryWith({ income: 6500, expenses: 100 }),
      ...accountsFor([["Conta corrente", 4114.71], ["Poupança", 380]]),
    });
    await renderDash();
    await waitFor(() => expect(stmtText()).toContain("Entrou R$ 6.500,00 hoje e a conta voltou ao azul."));
    fireEvent.click(screen.getByTestId("overview-statement-action"));
    expect(onNav).toHaveBeenCalledWith("transactions", { txFrom: "2026-04-15", txTo: "2026-04-15" });
  });

  it("6 · mês tranquilo: 'R$ 613 a menos', sem ação", async () => {
    serve({ summary: summaryWith({ income: 5000, expenses: PREVISTO_HOJE - 613 }) });
    await renderDash();
    expect(stmtText()).toBe("Abril segue tranquilo: você gastou R$ 613 a menos que o previsto até hoje.");
    expect(screen.queryByTestId("overview-statement-action")).toBeNull();
  });

  it("7 · período sem lançamentos precede todas as outras linhas", async () => {
    serve({
      summary: { ...defaultSummary(), total_income: 0, total_expenses: 0, balance: 0, total_transactions: 0 },
      alerts: [apiBudgetNearLimit()],
    });
    await renderDash();
    expect(stmtText()).toBe("Abril começou com a conta no azul. Bom momento para registrar as primeiras contas do mês.");
    expect(screen.queryByTestId("overview-statement-action")).toBeNull();
  });

  it("com dois estados ao mesmo tempo aparece o de cima da tabela: conta negativa + orçamento em 86%", async () => {
    serve({
      summary: summaryWith({ income: 0, expenses: 512.4 }),
      ...accountsFor([["Conta corrente", -2385.29]]),
      alerts: [apiBudgetNearLimit({ name: "Lazer", usage: 86 })],
    });
    await renderDash();
    await waitFor(() => expect(api.calls.alerts.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 30));
    expect(stmtText()).toContain("Sua conta está no vermelho");
    expect(stmtText()).not.toContain("Lazer");
  });

  it("nenhuma linha se aplica: o topo tem só a saudação (a tela não inventa frase)", async () => {
    serve({ summary: summaryWith({ income: 5000, expenses: PREVISTO_HOJE }) });
    await renderDash();
    expect(screen.queryByTestId("overview-statement")).toBeNull();
  });

  it("o texto só usa 'a menos/a mais que o previsto': sem 'renda declarada', 'esperado' nem 'ritmo linear'", async () => {
    serve({ summary: summaryWith({ income: 5000, expenses: PREVISTO_HOJE + 640 }) });
    const { container } = await renderDash();
    const all = container.textContent;
    expect(all).not.toMatch(/renda declarada/i);
    expect(all).not.toMatch(/esperad/i);
    expect(all).not.toMatch(/ritmo linear/i);
    expect(all).not.toMatch(/Sereno/);
  });

  it("sem nome no perfil, a saudação vem sem vírgula", async () => {
    serve();
    await renderDash({}, { first_name: "" });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Bom dia$/);
  });
});

describe("card principal — veredito, Saldo total e cor", () => {
  it("saldo negativo leva a etiqueta Urgente mesmo com o gasto abaixo do previsto", async () => {
    serve({
      summary: summaryWith({ income: 3000, expenses: PREVISTO_HOJE - 1000 }),
      ...accountsFor([["Conta corrente", -50]]),
    });
    await renderDash();
    expect(screen.getByTestId("overview-verdict")).toHaveTextContent("Urgente");
    expectCardPaint("red");
    // O ritmo está bom e a barra diz isso: as duas coisas são verdade.
    expectBarPaint("green");
  });

  it("'no vermelho' sem receita: o card fica vermelho e a barra verde", async () => {
    serve({
      summary: summaryWith({ income: 0, expenses: 512.4 }),
      ...accountsFor([["Conta corrente", -2385.29], ["Poupança", 380]]),
    });
    await renderDash();
    expectCardPaint("red");
    expectBarPaint("green");
    expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("−R$ 2.005,29");
  });

  it("gasto no ritmo, sem aviso: etiqueta Bom e card verde", async () => {
    serve({ summary: summaryWith({ income: 5000, expenses: PREVISTO_HOJE - 613 }) });
    await renderDash();
    expect(screen.getByTestId("overview-verdict")).toHaveTextContent("Bom");
    expectCardPaint("green");
  });

  it("gasto acima do previsto: etiqueta Atenção e card âmbar", async () => {
    serve({ summary: summaryWith({ income: 5000, expenses: PREVISTO_HOJE + 100 }) });
    await renderDash();
    expect(screen.getByTestId("overview-verdict")).toHaveTextContent("Atenção");
    expectCardPaint("amber");
  });

  it("fatura que vence hoje com saldo positivo: etiqueta Urgente e card âmbar (vermelho é só saldo negativo)", async () => {
    serve({
      cards: [{ id: 7, description: "Principal", currency: "BRL" }],
      invoices: { 7: { month: "2026-04", due_date: "2026-04-15", status: "closed", total_amount: { amount: "10.00", currency: "BRL" } } },
    });
    await renderDash();
    await waitFor(() => expect(screen.getByTestId("overview-verdict")).toHaveTextContent("Urgente"));
    expectCardPaint("amber");
  });

  it("o número grande tem o rótulo 'Saldo total', soma de N contas, e a lista das contas", async () => {
    serve();
    await renderDash();
    const saldo = screen.getByTestId("dashboard-headline-saldo-conta");
    expect(saldo).toHaveTextContent("Saldo total");
    expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 5.000,00");
    expect(screen.getByTestId("overview-accounts-caption")).toHaveTextContent("Soma de 2 contas");
    // Na ordem em que a API devolve: nome · banco à esquerda, saldo na moeda da conta à direita.
    const rows = screen.getAllByTestId("overview-account-row").map((r) => [r.children[1].textContent, r.children[2].textContent]);
    expect(rows).toEqual([
      ["Conta corrente · Banco Principal", "R$ 4.000,00"],
      ["Poupança · Banco Principal", "R$ 1.000,00"],
    ]);
  });

  it("com duas moedas aparecem dois saldos, um por moeda, e nenhuma soma", async () => {
    serve({
      ...accountsFor([["Conta corrente", 2000], ["Conta nos EUA", 300, "USD"]]),
      summary: summaryWith({ income: 5000, expenses: PREVISTO_HOJE - 613 }),
    });
    await renderDash();
    expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 2.000,00");
    expect(screen.getByTestId("overview-balance-USD")).toHaveTextContent("US$ 300,00");
    expect(screen.queryByText(/2\.300/)).toBeNull();
    expect(screen.getByTestId("overview-accounts-caption")).toHaveTextContent("2 contas em 2 moedas");
  });

  it("uma conta negativa em outra moeda também leva a Urgente (as moedas não se compensam)", async () => {
    serve({
      ...accountsFor([["Conta corrente", 9000], ["Conta nos EUA", -20, "USD"]]),
      summary: summaryWith({ income: 5000, expenses: PREVISTO_HOJE - 613 }),
    });
    await renderDash();
    expect(screen.getByTestId("overview-verdict")).toHaveTextContent("Urgente");
  });

  it("a moeda negativa vir PRIMEIRO na lista (BRL −20, USD 300) também leva a Urgente e ao card vermelho", async () => {
    serve({
      ...accountsFor([["Conta corrente", -20], ["Conta nos EUA", 300, "USD"]]),
      summary: summaryWith({ income: 5000, expenses: PREVISTO_HOJE - 613 }),
    });
    await renderDash();
    expect(screen.getByTestId("overview-verdict")).toHaveTextContent("Urgente");
    expectCardPaint("red");
  });

  it("contas todas fora do total (lista vazia): card neutro e sem etiqueta Bom", async () => {
    serve({
      orgBalances: {
        as_of: "2026-04-15T12:00:00",
        total: { amount: "0", currency: "BRL" },
        accounts: [apiAccountBalance({ id: "a0", name: "Poupança", balance: 100, include: false })],
      },
      accounts: [{ id: "a0", name: "Poupança", type: "checking", institution: "Banco Principal", include_in_total: false }],
      summary: summaryWith({ income: 5000, expenses: PREVISTO_HOJE - 613 }),
    });
    render(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...baseProps} />
      </FinclaPageContext.Provider>,
    );
    await waitFor(() => expect(screen.getByTestId("overview-entrou")).not.toHaveTextContent("—"));
    expect(screen.queryByTestId("overview-verdict")).toBeNull();
    expectCardPaint("neutral");
  });

  it("marcar a fatura como paga recarrega os saldos: o número e a cor do card acompanham", async () => {
    serve({
      cards: [{ id: 7, description: "Principal", currency: "BRL" }],
      invoices: { 7: { month: "2026-04", due_date: "2026-04-15", status: "closed", total_amount: { amount: "1638.25", currency: "BRL" } } },
    });
    await renderDash();
    await waitFor(() => expect(stmtText()).toContain("vence hoje"));
    expectCardPaint("amber");
    // O pagamento tira o dinheiro da conta: o próximo GET /balances já vem negativo.
    Object.assign(api.state, accountsFor([["Conta corrente", -300], ["Poupança", 0]]));
    fireEvent.click(screen.getByTestId("overview-statement-action"));
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("−R$ 300,00"));
    expectCardPaint("red");
  });

  it("trocar de organização limpa a fatura da anterior enquanto a nova carrega", async () => {
    serve({
      cards: [{ id: 7, description: "Principal", currency: "BRL" }],
      invoices: { 7: { month: "2026-04", due_date: "2026-04-15", status: "closed", total_amount: { amount: "1638.25", currency: "BRL" } } },
    });
    const view = await renderDash();
    await waitFor(() => expect(stmtText()).toContain("vence hoje"));
    // A organização B responde devagar e sem fatura nenhuma.
    server.use(http.get("*/v1/credit-cards", async () => { await delay(400); return HttpResponse.json([]); }));
    view.rerender(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...baseProps} organizationId="org-b" />
      </FinclaPageContext.Provider>,
    );
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.queryByText(/vence hoje/)).toBeNull();
  });

  it("saldo só em outra moeda que a base + receita hoje: não diz que 'a conta voltou ao azul'", async () => {
    serve({
      incomeToday: 6500,
      summary: summaryWith({ income: 6500, expenses: 100 }),
      ...accountsFor([["Conta nos EUA", 100, "USD"]]),
    });
    await renderDash();
    expect(screen.queryByText(/voltou ao azul/)).toBeNull();
  });

  it("sem a lista por conta, o total do resumo sustenta o número principal", async () => {
    serve({ orgBalances: null, balanceSummary: balanceSummary(329.91) });
    render(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...baseProps} />
      </FinclaPageContext.Provider>,
    );
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("329,91"));
  });

  it("saldo que não veio: erro no Saldo total com 'Tentar de novo' (pacote 1) — nunca zero, nunca esqueleto eterno", async () => {
    serve({ orgBalances: null, balanceSummary: null, summary: summaryWith({ income: 5000, expenses: PREVISTO_HOJE - 613 }) });
    render(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...baseProps} />
      </FinclaPageContext.Provider>,
    );
    await waitFor(() => expect(within(screen.getByTestId("dashboard-headline-saldo-conta")).getByTestId("section-error")).toBeTruthy(), { timeout: 8000 });
    expect(screen.getByTestId("dashboard-headline-saldo-conta")).not.toHaveTextContent("R$ 0,00");
    expect(within(screen.getByTestId("dashboard-headline-saldo-conta")).getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
    // Saldo desconhecido não é "Bom": sem etiqueta e card neutro, mesmo com o gasto abaixo do previsto.
    await waitFor(() => expect(screen.getByTestId("overview-entrou")).not.toHaveTextContent("—"));
    expect(screen.queryByTestId("overview-verdict")).toBeNull();
    expectCardPaint("neutral");
    expect(screen.queryByTestId("overview-statement")).toBeNull();
  });
});

describe("card principal — Entrou · Saiu · Resultado e a barra da renda", () => {
  it("Entrou, Saiu e Resultado aparecem uma vez só na tela, dentro do card", async () => {
    serve({ summary: summaryWith({ income: 6500, expenses: 4420 }) });
    await renderDash();
    for (const label of ["Entrou", "Saiu", "Resultado do mês"]) {
      expect(screen.getAllByText(label)).toHaveLength(1);
    }
    expect(screen.getByTestId("overview-entrou")).toHaveTextContent("R$ 6.500,00");
    expect(screen.getByTestId("overview-saiu")).toHaveTextContent("R$ 4.420,00");
    expect(screen.getByTestId("overview-resultado")).toHaveTextContent("+R$ 2.080,00");
    expect(card().contains(screen.getByTestId("overview-entrou"))).toBe(true);
    // A fileira de 4 cards de resumo saiu.
    expect(screen.queryByTestId("dashboard-kpi-receitas")).toBeNull();
    expect(screen.queryByTestId("dashboard-kpi-despesas")).toBeNull();
  });

  it("resultado negativo mostra o sinal e fica vermelho", async () => {
    serve({ summary: summaryWith({ income: 1000, expenses: 2200 }) });
    await renderDash();
    expect(screen.getByTestId("overview-resultado")).toHaveTextContent("−R$ 1.200,00");
  });

  it("a barra diz 'R$ X de R$ <renda> da sua renda', com a marca do previsto até hoje no '?'", async () => {
    serve({ summary: summaryWith({ income: 6500, expenses: 1200 }) });
    await renderDash();
    const bar = screen.getByTestId("overview-income-bar");
    expect(bar.textContent.replace(/\s+/g, " ")).toContain("R$ 1.200,00 de R$ 4.800,00 da sua renda");
    expect(screen.getByTestId("overview-income-fill").style.width).toBe("25%");
    expect(screen.getByTestId("overview-income-mark").style.left).toBe("50%");
    fireEvent.click(within(bar).getByRole("button", { name: "O que é a marca na barra" }));
    expect(screen.getByRole("tooltip")).toHaveTextContent("quanto teria saído até hoje se você gastasse por igual todos os dias: R$ 2.400,00");
  });

  it.each([
    ["abaixo do previsto", PREVISTO_HOJE - 600, "green"],
    ["no previsto", PREVISTO_HOJE, "green"],
    ["até 10 pontos acima (R$ 480 = 10%)", PREVISTO_HOJE + 480, "amber"],
    ["além de 10 pontos (R$ 481)", PREVISTO_HOJE + 481, "red"],
  ])("a barra segue o tom do ritmo: %s → %s", async (_label, expenses, tone) => {
    serve({ summary: summaryWith({ income: 6500, expenses }) });
    await renderDash();
    expectBarPaint(tone);
  });

  it.each([
    // Recorte 11–20/04 (10 dias de 30; 5 decorridos em 15/04): previsto R$ 800 sobre a renda mensal de R$ 4.800.
    ["10 pontos da renda mensal acima do previsto (R$ 480)", 800 + 480, "amber"],
    ["acima de 10 pontos da renda mensal (R$ 481)", 800 + 481, "red"],
    ["abaixo do previsto", 700, "green"],
  ])("recorte parcial: o tom da barra mede o gasto contra a renda MENSAL, não a do recorte: %s → %s", async (_l, expenses, tone) => {
    localStorage.setItem(
      "fincla.dashboard.period.v1",
      JSON.stringify({ version: 1, orgs: { "org-overview": { presetId: "personalizado", customStart: "2026-04-11", customEnd: "2026-04-20" } } }),
    );
    serve({ summary: summaryWith({ income: 6500, expenses }) });
    await renderDash();
    expect(screen.getByTestId("overview-income-bar").textContent.replace(/\s+/g, " ")).toContain("de R$ 1.600,00 da sua renda");
    expectBarPaint(tone);
  });

  it("diferença de R$ 0,30 acima do previsto: a barra fica verde e não há frase 'a mais' (uma conta só)", async () => {
    serve({ summary: summaryWith({ income: 6500, expenses: PREVISTO_HOJE + 0.3 }) });
    await renderDash();
    expectBarPaint("green");
    expect(screen.queryByText(/a mais/)).toBeNull();
  });

  it("sem renda no perfil, não há barra nem convite 'Informe sua renda'", async () => {
    serve();
    await renderDash({ declaredMonthlyIncome: null });
    expect(screen.queryByTestId("overview-income-bar")).toBeNull();
    expect(screen.queryByTestId("overview-income-invite")).toBeNull();
    expect(screen.queryByText(/Informe sua renda/)).toBeNull();
  });

  it("totais desconhecidos aparecem como '—' e levam a veredito neutro (sem etiqueta Bom)", async () => {
    serve({ summary: { ...defaultSummary(), total_income: null, total_expenses: null, balance: null } });
    await renderDash();
    expect(screen.getByTestId("overview-entrou")).toHaveTextContent("—");
    expect(screen.getByTestId("overview-saiu")).toHaveTextContent("—");
    expect(screen.getByTestId("overview-resultado")).toHaveTextContent("—");
    expect(screen.queryByTestId("overview-verdict")).toBeNull();
    expect(card()).toHaveAttribute("data-tone", "neutral");
    expect(screen.getByTestId("overview-income-bar").textContent).toContain("— de R$ 4.800,00 da sua renda");
  });

  it("período sem lançamentos: o card troca Entrou/Saiu pelo convite, na cor do saldo", async () => {
    serve({ summary: { ...defaultSummary(), total_income: 0, total_expenses: 0, balance: 0, total_transactions: 0 } });
    await renderDash();
    expect(screen.getByTestId("overview-no-activity")).toBeInTheDocument();
    expect(screen.queryByTestId("overview-entrou")).toBeNull();
    expectCardPaint("green");
  });

  it("#383: mês sem lançamentos não mostra a barra da renda nem a linha do ritmo", async () => {
    serve({ summary: { ...defaultSummary(), total_income: 0, total_expenses: 0, balance: 0, total_transactions: 0 } });
    await renderDash();
    expect(screen.getByTestId("overview-no-activity")).toBeInTheDocument();
    expect(screen.queryByTestId("overview-income-bar")).toBeNull();
    expect(screen.queryByTestId("overview-income-fill")).toBeNull();
    expect(card().textContent).not.toMatch(/da sua renda/);
    expect(card().textContent).not.toMatch(/a menos que o previsto|a mais que o previsto/);
  });

  it("#383: sem renda no perfil, o mês sem lançamentos não mostra convite, barra nem ritmo", async () => {
    serve({ summary: { ...defaultSummary(), total_income: 0, total_expenses: 0, balance: 0, total_transactions: 0 } });
    await renderDash({ declaredMonthlyIncome: null });
    expect(screen.getByTestId("overview-no-activity")).toBeInTheDocument();
    expect(screen.queryByTestId("overview-income-invite")).toBeNull();
    expect(screen.queryByTestId("overview-income-bar")).toBeNull();
    expect(card().textContent).not.toMatch(/a menos que o previsto|a mais que o previsto/);
  });

  it("o card termina com o link Projeção do mês → e não tem botões de ação no computador", async () => {
    serve({
      summary: summaryWith({ income: 0, expenses: 512.4 }),
      ...accountsFor([["Conta corrente", -100]]),
    });
    await renderDash();
    fireEvent.click(within(card()).getByRole("button", { name: "Projeção do mês →" }));
    expect(onNav).toHaveBeenCalledWith("rhythm");
    // A ação do estado ("Registrar receita") está ao lado da frase, não no card.
    expect(within(card()).queryByRole("button", { name: /Registrar receita/ })).toBeNull();
    expect(screen.getByTestId("overview-statement-action")).toBeInTheDocument();
  });

  it("com o resumo fora do ar o card avisa, sem inventar valores", async () => {
    serve({ summary: null });
    render(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...baseProps} />
      </FinclaPageContext.Provider>,
    );
    // O resumo tenta de novo antes de desistir.
    await screen.findByText("Dados do mês indisponíveis", {}, { timeout: 8000 });
    expect(screen.queryByTestId("overview-entrou")).toBeNull();
  }, 15000);
});

describe("celular — a frase sai e a ação vai para dentro do card", () => {
  const mobile = { stateCtrl: { mounted: true, isMobile: true } };

  it("a saudação vira o título grande (34 px), sem 'Início' e sem a frase", async () => {
    serve({
      summary: summaryWith({ income: 0, expenses: 512.4 }),
      ...accountsFor([["Conta corrente", -100]]),
    });
    await renderDash(mobile);
    expect(screen.getByTestId("overview-greeting").style.fontSize).toBe("34px");
    expect(screen.queryByText("Início")).toBeNull();
    expect(screen.queryByTestId("overview-statement")).toBeNull();
  });

  it("a ação do estado fica dentro do card e funciona", async () => {
    serve({
      summary: summaryWith({ income: 0, expenses: 512.4 }),
      ...accountsFor([["Conta corrente", -100]]),
    });
    await renderDash(mobile);
    const action = within(card()).getByTestId("overview-statement-action");
    expect(action).toHaveTextContent("Registrar receita");
    expect(action.style.minHeight).toBe("44px");
    fireEvent.click(action);
    expect(onNewTx).toHaveBeenCalledWith({ tipo: "receita" });
    // Uma ação só na tela.
    expect(screen.getAllByTestId("overview-statement-action")).toHaveLength(1);
  });

  it("sem ação no estado, o card não tem botão de ação", async () => {
    serve({ summary: summaryWith({ income: 5000, expenses: PREVISTO_HOJE - 613 }) });
    await renderDash(mobile);
    expect(screen.queryByTestId("overview-statement-action")).toBeNull();
  });
});

/* ---- Pacote 6 (fidelidade do card principal): F-13, F-14, F-17, F-18, F-19 ---- */
const before = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

/** Saldo de HOJE (accountsFor) + o saldo real no dia anterior ao início do período (31/03 → 15/04 é abril). */
const AT_MARCH_31 = "2026-03-31";

describe("card principal: saldo de abertura vem do saldo real do dia anterior (F-13)", () => {
  const opening = () => screen.queryByTestId("overview-opening-balance");

  /** Espera o saldo da data chegar (a chamada feita e a resposta assentada) antes de conferir a ausência. */
  const answered = async () => {
    await waitFor(() => expect(api.calls.balanceAt.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 80));
  };


  it("pede o saldo em 31/03 e mostra esse valor, não a conta 'saldo de hoje menos resultado'", async () => {
    // Hoje 5.000; o resumo traz uma compra de cartão com fatura aberta e um lançamento futuro
    // (entrou 1.500, saiu 900): a conta antiga daria 5.000 − 600 = 4.400. O saldo real era outro.
    serve({ summary: summaryWith({ income: 1500, expenses: 900 }), balanceAt: { [AT_MARCH_31]: balanceSummary(3777.55) } });
    await renderDash();
    await waitFor(() => expect(opening()).toBeTruthy());
    expect(api.calls.balanceAt).toEqual([AT_MARCH_31]);
    expect(opening().textContent).toBe("O período começou com saldo de R$ 3.777,55");
    expect(opening().textContent).not.toContain("4.400");
    expect(before(screen.getByTestId("dashboard-headline-resultado"), opening())).toBe(true);
    expect(before(opening(), screen.getByTestId("overview-income-bar"))).toBe(true);
  });

  it("saldo negativo aparece com o sinal e em vermelho", async () => {
    serve({
      summary: summaryWith({ income: 0, expenses: 512.4 }),
      ...accountsFor([["Conta corrente", -2385.29], ["Poupança", 380]]),
      balanceAt: { [AT_MARCH_31]: balanceSummary(-1492.89) },
    });
    await renderDash();
    await waitFor(() => expect(opening()).toBeTruthy());
    expect(opening().textContent).toBe("O período começou com saldo de −R$ 1.492,89");
    expect(within(opening()).getByText("−R$ 1.492,89")).toHaveStyle({ color: T.red });
  });

  it("some quando o saldo da data não chega (erro)", async () => {
    serve({ balanceAt: { [AT_MARCH_31]: "fail" } });
    await renderDash();
    await answered();
    expect(opening()).toBeNull();
  });

  it("com duas moedas nem busca o saldo da data, e a linha não aparece", async () => {
    serve({ ...accountsFor([["Conta corrente", 2000], ["Conta nos EUA", 300, "USD"]]), balanceAt: { [AT_MARCH_31]: balanceSummary(1000) } });
    await renderDash();
    await new Promise((r) => setTimeout(r, 80));
    expect(api.calls.balanceAt).toEqual([]);
    expect(opening()).toBeNull();
  });

  it("com uma moeda só diferente da base nem busca o saldo da data, e a linha não aparece", async () => {
    serve({ ...accountsFor([["Conta nos EUA", 300, "USD"]]), balanceAt: { [AT_MARCH_31]: balanceSummary(1000) } });
    await renderDash();
    await new Promise((r) => setTimeout(r, 80));
    expect(api.calls.balanceAt).toEqual([]);
    expect(opening()).toBeNull();
  });

  it("some com totais do período desconhecidos (mesmo com o saldo da data respondido)", async () => {
    serve({ summary: null, balanceAt: { [AT_MARCH_31]: balanceSummary(1000) } });
    await renderDash();
    await answered();
    expect(opening()).toBeNull();
  });

  it("some no período sem lançamentos (mesmo com o saldo da data respondido)", async () => {
    serve({ summary: { ...summaryWith({ income: 0, expenses: 0 }), total_transactions: 0 }, balanceAt: { [AT_MARCH_31]: balanceSummary(1000) } });
    await renderDash();
    await answered();
    expect(opening()).toBeNull();
  });

  it("em período encerrado some enquanto o saldo do último dia não vem (o resto é do período passado, #381)", async () => {
    serve({ balanceAt: { [AT_MARCH_31]: balanceSummary(1000), "2026-02-28": balanceSummary(900) } });
    await renderDash();
    await waitFor(() => expect(opening()).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
    await waitFor(() => expect(opening()).toBeNull());
  });

  it("na troca de período a linha antiga some até o novo saldo chegar", async () => {
    serve({ balanceAt: { [AT_MARCH_31]: balanceSummary(1000), "2026-04-09": balanceSummary(2222.22) } });
    await renderDash();
    await waitFor(() => expect(opening()).toBeTruthy());
    api.state.balanceAtDelayMs = 300;
    fireEvent.click(screen.getByRole("button", { name: /^Trocar período/ }));
    fireEvent.click(screen.getByRole("tab", { name: "Personalizado" }));
    fireEvent.click(document.querySelector('[data-ymd="2026-04-10"]'));
    fireEvent.click(document.querySelector('[data-ymd="2026-04-15"]'));
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /^Trocar período/ })).toHaveTextContent("10/04 – 15/04"));
    await waitFor(() => expect(api.calls.balanceAt).toContain("2026-04-09"));
    expect(opening()).toBeNull();
    await waitFor(() => expect(opening()?.textContent).toBe("O período começou com saldo de R$ 2.222,22"));
  });

  it("no celular nem busca o saldo da data, e a linha não aparece", async () => {
    serve({ balanceAt: { [AT_MARCH_31]: balanceSummary(1000) } });
    await renderDash({ stateCtrl: { mounted: true, isMobile: true } });
    await new Promise((r) => setTimeout(r, 80));
    expect(api.calls.balanceAt).toEqual([]);
    expect(opening()).toBeNull();
  });

  it("na recarga depois de salvar mantém o último valor da mesma data, esmaecido, em vez de sumir", async () => {
    serve({ balanceAt: { [AT_MARCH_31]: balanceSummary(3777.55) } });
    const wrap = (token) => (
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...baseProps} transactionsRefreshToken={token} />
      </FinclaPageContext.Provider>
    );
    const view = await renderDash();
    await waitFor(() => expect(opening()).toBeTruthy());
    expect(opening()).toHaveStyle({ opacity: "1" });
    // A resposta fica segurada até o teste liberá-la: nada depende de quanto tempo a máquina leva.
    let release;
    api.state.balanceAtGate = new Promise((r) => { release = r; });
    view.rerender(wrap(1));
    await waitFor(() => expect(api.calls.balanceAt.length).toBe(2));
    expect(opening()?.textContent).toBe("O período começou com saldo de R$ 3.777,55");
    expect(opening()).toHaveStyle({ opacity: "0.5" });
    release();
    await waitFor(() => expect(opening()).toHaveStyle({ opacity: "1" }));
    expect(opening().textContent).toBe("O período começou com saldo de R$ 3.777,55");
  });
});

describe("card principal: quadradinho de cor da conta (F-14)", () => {
  it("cada conta tem o quadradinho de cor, estável entre renderizações e uma cor por conta", async () => {
    serve();
    const first = await renderDash();
    const colors = () => screen.getAllByTestId("overview-account-swatch").map((s) => s.style.background);
    const a = colors();
    expect(a).toHaveLength(2);
    expect(a[0]).not.toBe("");
    expect(a[0]).not.toBe(a[1]);
    const sw = screen.getAllByTestId("overview-account-swatch")[0];
    expect([sw.style.width, sw.style.height, sw.style.borderRadius]).toEqual(["8px", "8px", "2px"]);
    // O quadradinho vem antes do nome.
    const row = screen.getAllByTestId("overview-account-row")[0];
    expect(row.firstElementChild).toBe(sw);
    first.unmount();
    serve();
    await renderDash();
    expect(colors()).toEqual(a);
  });

  it("a cor segue a conta (id), não a posição: inverter a ordem mantém a cor de cada uma", async () => {
    const withIds = (rows) => ({
      orgBalances: {
        as_of: "2026-04-15T12:00:00",
        total: { amount: "5000", currency: "BRL" },
        accounts: rows.map(([id, , balance]) => apiAccountBalance({ id, name: id.replace("id-", ""), balance, currency: "BRL" })),
      },
      accounts: rows.map(([id, name]) => ({ id, name, type: "checking", institution: "Banco Principal", include_in_total: true })),
    });
    const colorsByName = () => Object.fromEntries(screen.getAllByTestId("overview-account-row").map((r) => [r.children[1].textContent.split(" · ")[0], r.children[0].style.background]));
    serve(withIds([["id-Conta corrente", "Conta corrente", 4000], ["id-Poupança", "Poupança", 1000]]));
    const first = await renderDash();
    const original = colorsByName();
    expect(Object.keys(original)).toEqual(["Conta corrente", "Poupança"]);
    first.unmount();
    serve(withIds([["id-Poupança", "Poupança", 1000], ["id-Conta corrente", "Conta corrente", 4000]]));
    await renderDash();
    const reversed = colorsByName();
    expect(Object.keys(reversed)).toEqual(["Poupança", "Conta corrente"]);
    expect(reversed).toEqual(original);
  });

  it("as cores vêm dos tokens", async () => {
    serve();
    await renderDash();
    const allowed = [T.purple, T.blue, T.green, T.amber, T.blueBar, T.purpleBar].map((c) => asStored("background", c));
    for (const sw of screen.getAllByTestId("overview-account-swatch")) expect(allowed).toContain(sw.style.background);
  });
});

describe("card principal no celular: ordem e conteúdo da prancha (F-18, F-19)", () => {
  const mobile = { stateCtrl: { mounted: true, isMobile: true } };
  const redAccounts = () => serve({
    summary: summaryWith({ income: 0, expenses: 512.4 }),
    ...accountsFor([["Conta corrente", -2385.29], ["Poupança", 380]]),
  });

  it("não tem 'Soma de N contas', lista de contas nem 'Projeção do mês'", async () => {
    redAccounts();
    await renderDash(mobile);
    expect(screen.queryByTestId("overview-accounts-caption")).toBeNull();
    expect(screen.queryByTestId("overview-accounts")).toBeNull();
    expect(within(card()).queryByText(/Projeção do mês/)).toBeNull();
  });

  it("a ordem é etiqueta, saldo, Entrou/Saiu/Resultado, barra, texto da renda, avisos, ação logo abaixo do aviso que ela resolve, Ver detalhes", async () => {
    redAccounts();
    await renderDash(mobile);
    const lines = screen.getAllByTestId("alerts-line");
    // BUG-02 (decisão 11): "Registrar receita" resolve o aviso "Nenhuma receita…" e fica colada nele, não depois de todas as linhas.
    const resolved = lines.find((l) => l.textContent.includes("Nenhuma receita"));
    expect(resolved.closest("li").nextElementSibling).toContainElement(screen.getByTestId("overview-statement-action"));
    const seq = [
      screen.getByTestId("overview-verdict"),
      screen.getByTestId("overview-balance-BRL"),
      screen.getByTestId("dashboard-headline-resultado"),
      screen.getByTestId("overview-income-track"),
      screen.getByTestId("overview-income-text"),
      lines[0],
      resolved,
      screen.getByTestId("overview-statement-action"),
      within(card()).getByRole("button", { name: /^Ver (detalhes|todos os avisos)/ }),
    ].filter((el, i, all) => all.indexOf(el) === i);
    for (let i = 0; i < seq.length - 1; i += 1) expect([i, before(seq[i], seq[i + 1])]).toEqual([i, true]);
    expect(screen.getByTestId("overview-income-text").textContent.replace(/\s+/g, " ")).toContain("R$ 512,40 de R$ 4.800,00 da sua renda");
  });

  it("medidas da prancha do celular: sem título do período, 'Resultado', 18 px de respiro e gap 10", async () => {
    redAccounts();
    await renderDash(mobile);
    expect(card().textContent).not.toContain("Abril até hoje");
    expect(screen.getByTestId("overview-resultado").previousElementSibling).toHaveTextContent(/^Resultado$/);
    expect(card()).toHaveStyle({ padding: "18px", gap: "10px" });
    expect(card().style.background).toContain("120% 120% at 0% 0%");
    const stats = screen.getByTestId("dashboard-headline-resultado");
    expect(stats).toHaveStyle({ gap: "12px", paddingTop: "10px", borderTop: `1px solid ${T.grayLight}` });
    expect(screen.getByTestId("overview-income-track")).toHaveStyle({ height: "8px", marginTop: "4px" });
    expect(screen.getByTestId("overview-income-mark")).toHaveStyle({ height: "16px", top: "-4px" });
    // Saldo total no celular: tamanho fixo (40px) declarado antes do ajustado por container query (@supports).
    const fit = screen.getByTestId("overview-balance-fit");
    expect(fit.style.getPropertyValue("--vg-balance-px")).toBe("40px");
    expect(fit.style.getPropertyValue("--vg-balance-fit")).toMatch(/^clamp\(20px, calc\(100cqw \//);
    expect(screen.getByTestId("overview-balance-BRL").className).toBe("vg-balance-row");
    const css = document.head.querySelector("style[data-vg-style=vg-balance]").textContent;
    expect(css.indexOf(".vg-balance-row{font-size:var(--vg-balance-px)}")).toBeLessThan(css.indexOf("@supports (container-type:inline-size)"));
    expect(screen.getByTestId("overview-income-text")).toHaveStyle({ fontSize: "13px" });
    // Dinheiro atômico: a renda ("de R$ 4.800,00") não parte "R$" do número ao quebrar a linha.
    const incomeSpans = [...screen.getByTestId("overview-income-text").querySelectorAll("span")].filter((el) => /R\$/.test(el.textContent) && !el.querySelector("span"));
    expect(incomeSpans.length).toBeGreaterThan(0);
    for (const el of incomeSpans) expect(el).toHaveStyle({ whiteSpace: "nowrap" });
    // O "?" se vê com 24 px (prancha) e toca 44 × 44 (a caixa é maior, o círculo desenhado dentro é o de 24).
    const tip = within(screen.getByTestId("overview-income-text")).getByRole("button");
    expect(tip).toHaveStyle({ width: "44px", height: "44px" });
    expect(tip.firstElementChild).toHaveStyle({ width: "24px", height: "24px" });
    expect(screen.getByText("Saldo total")).toHaveStyle({ fontSize: "11px" });
    expect(screen.getByTestId("overview-statement-action")).toHaveStyle({ borderRadius: "10px", minHeight: "44px", fontSize: "14px" });
  });

  it("no computador continua 'Resultado do mês' e o título 'Abril até hoje'", async () => {
    redAccounts();
    await renderDash();
    expect(screen.getByTestId("overview-resultado").previousElementSibling).toHaveTextContent("Resultado do mês");
    expect(card().textContent).toContain("Abril até hoje");
  });

  it("rodapé dos avisos no celular: space-between como a FinalAvisos, borda superior e 8 px", async () => {
    redAccounts();
    await renderDash(mobile);
    const footer = screen.getByTestId("alerts-footer");
    expect(footer).toHaveStyle({ justifyContent: "space-between", paddingTop: "8px", borderTop: `1px solid ${T.grayLight}` });
    const link = within(footer).getByRole("button", { name: /^Ver (detalhes|todos os avisos)/ });
    expect(link).toHaveStyle({ fontSize: "13px", fontWeight: "600" });
  });

  it("rodapé dos avisos como na FinalAvisos no computador: texto à esquerda, link à direita, borda e 12 px", async () => {
    redAccounts();
    await renderDash();
    const footer = screen.getByTestId("alerts-footer");
    expect(footer).toHaveStyle({ justifyContent: "space-between", paddingTop: "12px", borderTop: `1px solid ${T.grayLight}` });
    expect(before(screen.getByTestId("alerts-more"), within(footer).getByRole("button"))).toBe(true);
    expect(screen.getByTestId("alerts-more")).toHaveStyle({ fontSize: "12px", color: T.inkGhost });
  });

  it("avisos com erro (500): a ação do estado continua no card, uma vez só, no fim da coluna", async () => {
    serve({
      summary: summaryWith({ income: 1000, expenses: 4000 }),
      ...accountsFor([["Conta corrente", -2385.29], ["Poupança", 380]]),
      alertsMode: "fail",
    });
    await renderDash(mobile);
    expect(screen.queryByTestId("alerts-card")).toBeNull();
    const action = screen.getAllByTestId("overview-statement-action");
    expect(action).toHaveLength(1);
    expect(card().contains(action[0])).toBe(true);
    expect(before(screen.getByTestId("overview-income-text"), action[0])).toBe(true);
    fireEvent.click(action[0]);
    // Sem os avisos do servidor não há "não entrou receita" (a frase lê o mesmo sinal do card); vale o ritmo: gasto acima do previsto.
    expect(onNav).toHaveBeenCalledWith("transactions", { txFrom: "2026-04-01", txTo: "2026-04-30" });
  });

  it("avisos lentos: a ação (que depende deles) espera com o resto da frase — o esqueleto reserva o lugar — e chega DENTRO do bloco de avisos, uma vez só", async () => {
    serve({
      summary: summaryWith({ income: 0, expenses: 512.4 }),
      ...accountsFor([["Conta corrente", -2385.29], ["Poupança", 380]]),
      alertsMode: 1500,
    });
    render(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...baseProps} {...mobile} />
      </FinclaPageContext.Provider>,
    );
    await waitFor(() => expect(screen.queryByTestId("overview-saiu")).toBeTruthy(), { timeout: 8000 });
    // a frase e o botão dependem do que os avisos dizem: não se mostra um e troca depois
    expect(screen.queryByTestId("alerts-card")).toBeNull();
    expect(screen.queryByTestId("overview-statement-action")).toBeNull();
    await screen.findByTestId("alerts-card", {}, { timeout: 5000 });
    await waitFor(() => expect(screen.getByTestId("alerts-card").contains(screen.getByTestId("overview-statement-action"))).toBe(true));
    expect(screen.getAllByTestId("overview-statement-action")).toHaveLength(1);
  });

  it("tocar na ação não abre a gaveta de avisos", async () => {
    redAccounts();
    await renderDash(mobile);
    fireEvent.click(screen.getByTestId("overview-statement-action"));
    expect(onNewTx).toHaveBeenCalledWith({ tipo: "receita" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("no computador o texto da renda continua acima da barra e a lista de contas existe", async () => {
    redAccounts();
    await renderDash();
    expect(before(screen.getByTestId("overview-income-text"), screen.getByTestId("overview-income-track"))).toBe(true);
    expect(screen.getByTestId("overview-accounts")).toBeInTheDocument();
    expect(within(card()).getByText(/Projeção do mês/)).toBeInTheDocument();
  });
});

describe("card principal: linha entre as colunas só quando elas estão lado a lado (F-17)", () => {
  const widthOf = new Map();
  const roInstances = [];
  let origRO;
  let origOffset;
  beforeEach(() => {
    origRO = globalThis.ResizeObserver;
    roInstances.length = 0;
    globalThis.ResizeObserver = class {
      constructor(cb) { this.cb = cb; this.disconnected = false; roInstances.push(this); }
      observe() {}
      unobserve() {}
      disconnect() { this.disconnected = true; }
    };
    origOffset = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
      configurable: true,
      get() { return this.dataset?.testid === "overview-main-card-frame" ? widthOf.get("card") ?? 0 : 0; },
    });
  });
  afterEach(() => {
    globalThis.ResizeObserver = origRO;
    if (origOffset) Object.defineProperty(HTMLElement.prototype, "offsetWidth", origOffset);
    else delete HTMLElement.prototype.offsetWidth;
  });

  const divider = () => screen.getByTestId("overview-card-right-column");

  it("card de 600 px: colunas empilhadas e sem a linha vertical", async () => {
    widthOf.set("card", 600);
    serve();
    await renderDash();
    expect(card().style.gridTemplateColumns).toBe("1fr");
    expect(divider().style.borderLeft).not.toContain("1px solid");
    expect(divider().style.paddingLeft).toBe("0px");
  });

  it("card de 1100 px: duas colunas e a linha vertical", async () => {
    widthOf.set("card", 1100);
    serve();
    await renderDash();
    expect(card().style.gridTemplateColumns).toBe("1fr 1fr");
    expect(divider().style.borderLeft).toContain("1px solid");
    expect(divider().style.paddingLeft).toBe("28px");
  });

  it("o aviso de redimensionamento de 1100 para 600 px empilha as colunas; ao desmontar, desconecta", async () => {
    widthOf.set("card", 1100);
    serve();
    const view = await renderDash();
    expect(card().style.gridTemplateColumns).toBe("1fr 1fr");
    const observers = roInstances.filter((r) => !r.disconnected);
    expect(observers.length).toBeGreaterThan(0);
    widthOf.set("card", 600);
    act(() => observers.forEach((r) => r.cb([])));
    expect(card().style.gridTemplateColumns).toBe("1fr");
    expect(divider().style.borderLeft).not.toContain("1px solid");
    expect(observers.some((r) => r.disconnected)).toBe(false);
    view.unmount();
    expect(observers.every((r) => r.disconnected)).toBe(true);
  });
});
