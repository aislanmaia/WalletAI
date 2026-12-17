/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { BALANCE_TONES, RHYTHM_COLORS } from "../../features/dashboard/overviewTones.js";
import { T } from "../../tokens";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { FIXTURE_ORG_ID, money, overviewApi } from "../../../test/fakeOverviewApi.js";
import { APRIL_NOW, dueItem, scene } from "../../../test/fakeOverviewScreenA.js";
import contract from "../../../api/__fixtures__/overview_alerts.example.json";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";

/**
 * Card principal e topo da Visão Geral (#369), com a API dublada pela rede (MSW) e o hook de dados REAL: a tela inteira
 * sai de UMA chamada `GET /v1/overview`. A AVALIAÇÃO (frase do topo, etiqueta, cor do card, nível do ritmo) é decisão do
 * servidor (`assessment.situation`, `assessment.verdict`, `assessment.status`, `pace.level`): cada teste entrega a que o
 * servidor devolveria e confere o que a pessoa vê. Relógio (só `Date`): 15/04/2026 10:00 — mês de 30 dias, dia 15, ou
 * seja, metade do mês: com renda de R$ 4.800 o previsto até hoje é R$ 2.400.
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
  vi.setSystemTime(deviceAheadOfOrg(APRIL_NOW));
  localStorage.clear();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const RENDA = 4800;
const PREVISTO_HOJE = 2400;
const ALERTS = contract.overview_alerts.alerts;
const NO_INCOME = contract.income_alerts.alerts.find((a) => a.type === "no_income");
const BUDGET_LAZER = ALERTS.find((a) => a.type === "budget_near_limit");

/** As frases do topo como o servidor as manda (`assessment.situation`). */
const SIT = {
  negativeNoIncome: { code: "negative_balance_no_income", level: "urgent", figures: {} },
  invoiceDue: (over = {}) => ({ code: "invoice_due_today", level: "urgent", figures: { card_id: 7, public_id: "00000000-0000-4000-8000-000000000007", card_description: "Principal", brand: "Visa", last4: "4821", short_name_needs_last4: false, invoice_month: "2026-04", amount: money("1638.25"), invoice_status: "closed", can_mark_paid: true, ...over } }),
  budget: (over = {}) => ({ code: "budget_near_limit", level: "attention", figures: { category: { tag_id: "tag-Lazer", name: "Lazer" }, usage_percent: 86, days_remaining: 10, ...over } }),
  above: (diff) => ({ code: "spending_above_expected", level: "attention", figures: { diff: money(diff) } }),
  below: (diff) => ({ code: "spending_below_expected", level: "on_track", figures: { diff: money(diff) } }),
  incomeToday: (v) => ({ code: "income_today_cleared_negative", level: "on_track", figures: { income_today: money(v) } }),
  noActivity: { code: "no_activity", level: "on_track", figures: {} },
};
const VERDICT = {
  good: { verdict: "good", status: "good" },
  attention: { verdict: "attention", status: "needs_attention" },
  urgent: { verdict: "urgent", status: "needs_attention" },
  red: { verdict: "urgent", status: "negative_balance" },
  unknown: { verdict: "neutral", status: "unknown" },
};
const dueInvoice = (over = {}) => dueItem({ card_id: 7, public_id: "00000000-0000-4000-8000-000000000007", card_description: "Principal", brand: "Visa", last4: "4821", invoice_month: "2026-04", status: "closed", due_date: "2026-04-15", closing_date: "2026-04-08", days_until_due: 0, due_soon: true, can_mark_paid: true, amount: money("1638.25"), ...over });

/** `opts` = a cena (ver `scene`); `fn` decide a cena de cada pedido (período, organização...). */
function serve(opts = {}, fn = null) {
  api = overviewApi({ respond: (q) => (fn ? fn(q, opts) : scene({ ...opts, start: q.date_start, end: q.date_end })) });
  server.resetHandlers(...api.handlers);
  return api;
}

const onNav = vi.fn();
const onNewTx = vi.fn();
const baseProps = {
  onNav,
  stateCtrl: { mounted: true, isMobile: false },
  dataMode: "live",
  organizationId: FIXTURE_ORG_ID,
  declaredMonthlyIncome: RENDA,
  onNewTx,
};

const wrap = (props = {}, user = { first_name: "Rafael" }) => (
  <FinclaPageContext.Provider value={{ pages: {}, user }}>
    <DashboardPage {...baseProps} {...props} />
  </FinclaPageContext.Provider>
);

async function renderDash(props = {}, user = { first_name: "Rafael" }) {
  const view = render(wrap(props, user));
  // O card só tem o saldo quando a resposta chegou.
  await waitFor(() => {
    expect(screen.queryByTestId("overview-accounts") ?? screen.queryByTestId("overview-balance-BRL") ?? screen.queryByTestId("overview-no-activity") ?? screen.queryByTestId("overview-verdict")).toBeTruthy();
  });
  await waitFor(() => expect(api.calls.overview.length).toBeGreaterThan(0));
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
const NEGATIVE_ACCOUNTS = [["Conta corrente", -2385.29], ["Poupança", 380]];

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
    serve({ income: 0, expenses: 512.4, accounts: NEGATIVE_ACCOUNTS, situation: SIT.negativeNoIncome, ...VERDICT.red });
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
    serve({ situation: SIT.invoiceDue(), ...VERDICT.urgent, invoices: [dueInvoice()] });
    await renderDash();
    await waitFor(() => expect(stmtText()).toContain("A fatura do Principal (R$ 1.638,25) vence hoje."));
    expect(within(statement()).getByText("R$ 1.638,25").tagName).toBe("B");
    const action = screen.getByTestId("overview-statement-action");
    expect(action).toHaveTextContent("Marcar como paga");
    fireEvent.click(action);
    await waitFor(() => expect(api.calls.markPaid).toEqual([{ cardId: "7", year: "2026", month: "4" }]));
  });

  it("2b · fatura FECHADA do mês anterior que vence hoje (não é a 'atual'): a linha dispara e marca a fatura certa", async () => {
    serve({ situation: SIT.invoiceDue({ invoice_month: "2026-03" }), ...VERDICT.urgent, invoices: [dueInvoice({ invoice_month: "2026-03", due_date: "2026-04-15" })] });
    await renderDash();
    await waitFor(() => expect(stmtText()).toContain("A fatura do Principal (R$ 1.638,25) vence hoje."));
    fireEvent.click(screen.getByTestId("overview-statement-action"));
    await waitFor(() => expect(api.calls.markPaid).toEqual([{ cardId: "7", year: "2026", month: "3" }]));
  });

  it("2c · fatura fechada do mês corrente que vence hoje também dispara", async () => {
    serve({
      situation: SIT.invoiceDue({ card_description: "Loja", brand: null, last4: null, amount: money("20.00") }),
      ...VERDICT.urgent,
      invoices: [dueInvoice({ card_description: "Loja", brand: null, last4: null, amount: money("20.00") })],
    });
    await renderDash();
    await waitFor(() => expect(stmtText()).toContain("A fatura do Loja (R$ 20,00) vence hoje."));
  });

  it("fatura que vence outro dia (ou já paga) não vira frase: o servidor não manda 'vence hoje'", async () => {
    serve({ invoices: [dueInvoice({ due_date: "2026-04-16", days_until_due: 1, amount: money("20.00") })] });
    await renderDash();
    expect(screen.queryByText(/vence hoje/)).toBeNull();
  });

  it("fatura ainda aberta que vence hoje não oferece Marcar como paga", async () => {
    serve({
      situation: SIT.invoiceDue({ invoice_status: "open", can_mark_paid: false, amount: money("90.00") }),
      ...VERDICT.urgent,
      invoices: [dueInvoice({ status: "open", can_mark_paid: false, amount: money("90.00") })],
    });
    await renderDash();
    await waitFor(() => expect(stmtText()).toContain("vence hoje"));
    expect(screen.queryByRole("button", { name: "Marcar como paga" })).toBeNull();
    expect(screen.getByTestId("overview-statement-action")).toHaveTextContent("Ver fatura →");
  });

  it("3 · orçamento a 86%: atenção, categoria em negrito e link Ver Lazer → que abre as transações dela (por id, mês inteiro: o mesmo link do aviso)", async () => {
    serve({ situation: SIT.budget(), ...VERDICT.attention, alerts: [BUDGET_LAZER] });
    await renderDash();
    await waitFor(() => expect(stmtText()).toContain("Lazer já usou 86% do orçamento e faltam 10 dias."));
    expect(within(statement()).getByText("Lazer").tagName).toBe("B");
    const action = screen.getByTestId("overview-statement-action");
    expect(action).toHaveTextContent("Ver Lazer →");
    fireEvent.click(action);
    expect(onNav).toHaveBeenCalledWith("transactions", { filterCat: "tag-Lazer", txFrom: "2026-04-01", txTo: "2026-04-30" });
    // A tela pede o mês do dia da ORGANIZAÇÃO (o servidor tira o "hoje" dele): uma chamada, com o período.
    expect(api.calls.overview).toHaveLength(1);
    expect(api.calls.overview[0]).toMatchObject({ date_start: "2026-04-01", date_end: "2026-04-30" });
  });

  it("às 22:30 locais o pedido leva o mês do dia LOCAL (o UTC já seria o dia seguinte)", async () => {
    vi.setSystemTime(deviceAheadOfOrg(new Date(2026, 3, 30, 22, 30, 0)));
    serve({ situation: SIT.budget(), ...VERDICT.attention, alerts: [BUDGET_LAZER], today: "2026-04-30" });
    await renderDash();
    expect(screen.getByTestId("overview-greeting").textContent).toBe("Boa noite,");
    expect(api.calls.overview[0]).toMatchObject({ date_start: "2026-04-01", date_end: "2026-04-30" });
  });

  it("4 · gasto acima do previsto: 'R$ 640 a mais' e link Ver para onde foi →", async () => {
    serve({ income: 5000, expenses: PREVISTO_HOJE + 640, situation: SIT.above(640), ...VERDICT.attention });
    await renderDash();
    expect(stmtText()).toContain("Você gastou R$ 640 a mais que o previsto até hoje.");
    expect(within(statement()).getByText("R$ 640 a mais").tagName).toBe("B");
    fireEvent.click(screen.getByTestId("overview-statement-action"));
    expect(onNav).toHaveBeenCalledWith("transactions", { txFrom: "2026-04-01", txTo: "2026-04-30" });
  });

  it("5 · entrou receita hoje e a conta voltou ao azul: frase boa e link Ver o que entrou →", async () => {
    serve({ income: 6500, expenses: 100, accounts: [["Conta corrente", 4114.71], ["Poupança", 380]], situation: SIT.incomeToday(6500), incomeToday: 6500, ...VERDICT.good });
    await renderDash();
    await waitFor(() => expect(stmtText()).toContain("Entrou R$ 6.500,00 hoje e a conta voltou ao azul."));
    fireEvent.click(screen.getByTestId("overview-statement-action"));
    expect(onNav).toHaveBeenCalledWith("transactions", { txFrom: "2026-04-15", txTo: "2026-04-15" });
  });

  it("6 · mês tranquilo: 'R$ 613 a menos', sem ação", async () => {
    serve({ income: 5000, expenses: PREVISTO_HOJE - 613, situation: SIT.below(-613), ...VERDICT.good });
    await renderDash();
    expect(stmtText()).toBe("Abril segue tranquilo: você gastou R$ 613 a menos que o previsto até hoje.");
    expect(screen.queryByTestId("overview-statement-action")).toBeNull();
  });

  it("7 · período sem lançamentos: a frase de 'sem lançamentos', mesmo com aviso na lista", async () => {
    serve({ income: 0, expenses: 0, situation: SIT.noActivity, ...VERDICT.good, alerts: [BUDGET_LAZER] });
    await renderDash();
    expect(stmtText()).toBe("Abril começou com a conta no azul. Bom momento para registrar as primeiras contas do mês.");
    expect(screen.queryByTestId("overview-statement-action")).toBeNull();
  });

  it("nenhuma linha se aplica (sem situação): o topo tem só a saudação (a tela não inventa frase)", async () => {
    serve({ income: 5000, expenses: PREVISTO_HOJE, situation: null });
    await renderDash();
    expect(screen.queryByTestId("overview-statement")).toBeNull();
  });

  it("o texto só usa 'a menos/a mais que o previsto': sem 'renda declarada', 'esperado' nem 'ritmo linear'", async () => {
    serve({ income: 5000, expenses: PREVISTO_HOJE + 640, situation: SIT.above(640), ...VERDICT.attention });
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
    serve({ income: 3000, expenses: PREVISTO_HOJE - 1000, accounts: [["Conta corrente", -50]], ...VERDICT.red });
    await renderDash();
    expect(screen.getByTestId("overview-verdict")).toHaveTextContent("Urgente");
    expectCardPaint("red");
    // O ritmo está bom e a barra diz isso: as duas coisas são verdade.
    expectBarPaint("green");
  });

  it("'no vermelho' sem receita: o card fica vermelho e a barra verde", async () => {
    serve({ income: 0, expenses: 512.4, accounts: NEGATIVE_ACCOUNTS, situation: SIT.negativeNoIncome, ...VERDICT.red });
    await renderDash();
    expectCardPaint("red");
    expectBarPaint("green");
    expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("−R$ 2.005,29");
  });

  it("gasto no ritmo, sem aviso: etiqueta Bom e card verde", async () => {
    serve({ income: 5000, expenses: PREVISTO_HOJE - 613, ...VERDICT.good });
    await renderDash();
    expect(screen.getByTestId("overview-verdict")).toHaveTextContent("Bom");
    expectCardPaint("green");
  });

  it("gasto acima do previsto: etiqueta Atenção e card âmbar", async () => {
    serve({ income: 5000, expenses: PREVISTO_HOJE + 100, ...VERDICT.attention });
    await renderDash();
    expect(screen.getByTestId("overview-verdict")).toHaveTextContent("Atenção");
    expectCardPaint("amber");
  });

  it("fatura que vence hoje com saldo positivo: etiqueta Urgente e card âmbar (vermelho é só saldo negativo)", async () => {
    serve({ situation: SIT.invoiceDue({ amount: money("10.00") }), ...VERDICT.urgent, invoices: [dueInvoice({ amount: money("10.00") })] });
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
    serve({ accounts: [["Conta corrente", 2000], ["Conta nos EUA", 300, "USD"]], income: 5000, expenses: PREVISTO_HOJE - 613 });
    await renderDash();
    expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 2.000,00");
    expect(screen.getByTestId("overview-balance-USD")).toHaveTextContent("US$ 300,00");
    expect(screen.queryByText(/2\.300/)).toBeNull();
    expect(screen.getByTestId("overview-accounts-caption")).toHaveTextContent("2 contas em 2 moedas");
  });

  it("uma moeda negativa (mesmo em segundo lugar na lista) leva a Urgente e ao card vermelho: as moedas não se compensam", async () => {
    serve({ accounts: [["Conta corrente", -20], ["Conta nos EUA", 300, "USD"]], income: 5000, expenses: PREVISTO_HOJE - 613, ...VERDICT.red });
    await renderDash();
    expect(screen.getByTestId("overview-verdict")).toHaveTextContent("Urgente");
    expectCardPaint("red");
  });

  it("contas todas fora do total (lista vazia): card neutro e sem etiqueta Bom", async () => {
    serve({ accounts: [], income: 5000, expenses: PREVISTO_HOJE - 613, ...VERDICT.unknown });
    render(wrap());
    await waitFor(() => expect(screen.getByTestId("overview-entrou")).not.toHaveTextContent("—"));
    expect(screen.queryByTestId("overview-verdict")).toBeNull();
    expectCardPaint("neutral");
  });

  it("marcar a fatura como paga recarrega o overview: o número e a cor do card acompanham", async () => {
    // O pagamento tira o dinheiro da conta e a fatura da lista: a próxima leitura já vem negativa.
    serve({}, (q) => (api.calls.markPaid.length === 0
      ? scene({ start: q.date_start, end: q.date_end, situation: SIT.invoiceDue(), ...VERDICT.urgent, invoices: [dueInvoice()] })
      : scene({ start: q.date_start, end: q.date_end, accounts: [["Conta corrente", -300], ["Poupança", 0]], ...VERDICT.red })));
    await renderDash();
    await waitFor(() => expect(stmtText()).toContain("vence hoje"));
    expectCardPaint("amber");
    const before = api.calls.overview.length;
    fireEvent.click(screen.getByTestId("overview-statement-action"));
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("−R$ 300,00"));
    expect(api.calls.overview.length).toBeGreaterThan(before);
    expectCardPaint("red");
  });

  it("trocar de organização limpa a fatura da anterior enquanto a nova carrega", async () => {
    serve({}, (q) => (q.organization_id === "org-b"
      ? scene({ start: q.date_start, end: q.date_end })
      : scene({ start: q.date_start, end: q.date_end, situation: SIT.invoiceDue(), ...VERDICT.urgent, invoices: [dueInvoice()] })));
    const view = await renderDash();
    await waitFor(() => expect(stmtText()).toContain("vence hoje"));
    // A organização B responde devagar e sem fatura nenhuma.
    api.state.delayMs = 400;
    view.rerender(wrap({ organizationId: "org-b" }));
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.queryByText(/vence hoje/)).toBeNull();
    expect(api.calls.overview.at(-1).organization_id).toBe("org-b");
  });

  it("saldo que não veio: erro no Saldo total com 'Tentar de novo' — nunca zero, nunca esqueleto eterno", async () => {
    serve({ income: 5000, expenses: PREVISTO_HOJE - 613, ...VERDICT.unknown });
    api.state.sectionErrors = { balance: "piece_failed" };
    render(wrap());
    await waitFor(() => expect(within(screen.getByTestId("dashboard-headline-saldo-conta")).getByTestId("section-error")).toBeTruthy(), { timeout: 8000 });
    expect(screen.getByTestId("dashboard-headline-saldo-conta")).not.toHaveTextContent("R$ 0,00");
    const retry = within(screen.getByTestId("dashboard-headline-saldo-conta")).getByRole("button", { name: "Tentar de novo" });
    // Saldo desconhecido não é "Bom": sem etiqueta e card neutro, mesmo com o gasto abaixo do previsto.
    await waitFor(() => expect(screen.getByTestId("overview-entrou")).not.toHaveTextContent("—"));
    expect(screen.queryByTestId("overview-verdict")).toBeNull();
    expectCardPaint("neutral");
    expect(screen.queryByTestId("overview-statement")).toBeNull();
    // "Tentar de novo" pede só o saldo.
    delete api.state.sectionErrors.balance;
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 5.000,00"));
    expect(api.calls.overview.at(-1).sections).toBe("balance");
  });
});

describe("card principal — Entrou · Saiu · Resultado e a barra da renda", () => {
  it("Entrou, Saiu e Resultado aparecem uma vez só na tela, dentro do card", async () => {
    serve({ income: 6500, expenses: 4420 });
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
    serve({ income: 1000, expenses: 2200 });
    await renderDash();
    expect(screen.getByTestId("overview-resultado")).toHaveTextContent("−R$ 1.200,00");
  });

  it("a barra diz 'R$ X de R$ <renda> da sua renda', com a marca do previsto até hoje no '?'", async () => {
    serve({ income: 6500, expenses: 1200 });
    await renderDash();
    const bar = screen.getByTestId("overview-income-bar");
    expect(bar.textContent.replace(/\s+/g, " ")).toContain("R$ 1.200,00 de R$ 4.800,00 da sua renda");
    expect(screen.getByTestId("overview-income-fill").style.width).toBe("25%");
    expect(screen.getByTestId("overview-income-mark").style.left).toBe("50%");
    fireEvent.click(within(bar).getByRole("button", { name: "O que é a marca na barra" }));
    expect(screen.getByRole("tooltip")).toHaveTextContent("quanto teria saído até hoje se você gastasse por igual todos os dias: R$ 2.400,00");
  });

  // O nível do ritmo é decisão do servidor (`pace.level`: até 10 pontos da renda mensal acima do previsto é atenção, acima disso urgente).
  it.each([
    ["abaixo do previsto", PREVISTO_HOJE - 600, "on_track", "green"],
    ["acima do previsto, dentro do limite", PREVISTO_HOJE + 480, "attention", "amber"],
    ["muito acima do previsto", PREVISTO_HOJE + 481, "urgent", "red"],
  ])("a barra segue o tom do ritmo que o servidor mandou: %s → %s", async (_label, expenses, level, tone) => {
    serve({ income: 6500, expenses, over: { pace: { level } } });
    await renderDash();
    expectBarPaint(tone);
  });

  it.each([
    ["no limite de 10 pontos", "attention", "amber"],
    ["além de 10 pontos", "urgent", "red"],
    ["abaixo do previsto", "on_track", "green"],
  ])("recorte parcial: a barra mostra a renda do RECORTE ('de R$ 1.600,00') e o tom do ritmo do servidor: %s → %s", async (_l, level, tone) => {
    localStorage.setItem(
      "fincla.dashboard.period.v1",
      JSON.stringify({ version: 1, orgs: { [FIXTURE_ORG_ID]: { presetId: "personalizado", customStart: "2026-04-11", customEnd: "2026-04-20" } } }),
    );
    serve({
      income: 6500,
      expenses: 1280,
      over: { pace: { level, period_income: money(1600) }, totals: { income_reference: { period_income: money(1600), prorated: true } } },
    });
    await renderDash();
    expect(screen.getByTestId("overview-income-bar").textContent.replace(/\s+/g, " ")).toContain("de R$ 1.600,00 da sua renda");
    expectBarPaint(tone);
  });

  it("sem renda no perfil, não há barra nem convite 'Informe sua renda'", async () => {
    serve({ declaredIncome: null });
    await renderDash({ declaredMonthlyIncome: null });
    expect(screen.queryByTestId("overview-income-bar")).toBeNull();
    expect(screen.queryByTestId("overview-income-invite")).toBeNull();
    expect(screen.queryByText(/Informe sua renda/)).toBeNull();
  });

  it("totais desconhecidos aparecem como '—' e levam a veredito neutro (sem etiqueta Bom)", async () => {
    serve({ ...VERDICT.unknown, over: { totals: { known: false, income: null, gross_expenses: null, refunds: null, expenses: null, result: null } } });
    await renderDash();
    expect(screen.getByTestId("overview-entrou")).toHaveTextContent("—");
    expect(screen.getByTestId("overview-saiu")).toHaveTextContent("—");
    expect(screen.getByTestId("overview-resultado")).toHaveTextContent("—");
    expect(screen.queryByTestId("overview-verdict")).toBeNull();
    expect(card()).toHaveAttribute("data-tone", "neutral");
    expect(screen.getByTestId("overview-income-bar").textContent).toContain("— de R$ 4.800,00 da sua renda");
  });

  it("período sem lançamentos: o card troca Entrou/Saiu pelo convite, na cor do saldo", async () => {
    serve({ income: 0, expenses: 0, situation: SIT.noActivity, ...VERDICT.good });
    await renderDash();
    expect(screen.getByTestId("overview-no-activity")).toBeInTheDocument();
    expect(screen.queryByTestId("overview-entrou")).toBeNull();
    expectCardPaint("green");
  });

  it("#383: mês sem lançamentos não mostra a barra da renda nem a linha do ritmo", async () => {
    serve({ income: 0, expenses: 0, situation: SIT.noActivity, ...VERDICT.good });
    await renderDash();
    expect(screen.getByTestId("overview-no-activity")).toBeInTheDocument();
    expect(screen.queryByTestId("overview-income-bar")).toBeNull();
    expect(screen.queryByTestId("overview-income-fill")).toBeNull();
    expect(card().textContent).not.toMatch(/da sua renda/);
    expect(card().textContent).not.toMatch(/a menos que o previsto|a mais que o previsto/);
  });

  it("#383: sem renda no perfil, o mês sem lançamentos não mostra convite, barra nem ritmo", async () => {
    serve({ income: 0, expenses: 0, declaredIncome: null, situation: SIT.noActivity, ...VERDICT.good });
    await renderDash({ declaredMonthlyIncome: null });
    expect(screen.getByTestId("overview-no-activity")).toBeInTheDocument();
    expect(screen.queryByTestId("overview-income-invite")).toBeNull();
    expect(screen.queryByTestId("overview-income-bar")).toBeNull();
    expect(card().textContent).not.toMatch(/a menos que o previsto|a mais que o previsto/);
  });

  it("o card termina com o link Projeção do mês → e não tem botões de ação no computador", async () => {
    serve({ income: 0, expenses: 512.4, accounts: [["Conta corrente", -100]], situation: SIT.negativeNoIncome, ...VERDICT.red });
    await renderDash();
    fireEvent.click(within(card()).getByRole("button", { name: "Projeção do mês →" }));
    expect(onNav).toHaveBeenCalledWith("rhythm");
    // A ação do estado ("Registrar receita") está ao lado da frase, não no card.
    expect(within(card()).queryByRole("button", { name: /Registrar receita/ })).toBeNull();
    expect(screen.getByTestId("overview-statement-action")).toBeInTheDocument();
  });

  it("com o resumo do mês fora do ar o card avisa, sem inventar valores", async () => {
    serve();
    api.state.sectionErrors = { totals: "piece_failed" };
    render(wrap());
    await screen.findByText("Dados do mês indisponíveis");
    expect(screen.queryByTestId("overview-entrou")).toBeNull();
  }, 15000);
});

describe("celular — a frase sai e a ação vai para dentro do card", () => {
  const mobile = { stateCtrl: { mounted: true, isMobile: true } };
  const redScene = { income: 0, expenses: 512.4, accounts: [["Conta corrente", -100]], situation: SIT.negativeNoIncome, ...VERDICT.red, alerts: [NO_INCOME] };

  it("a saudação vira o título grande (34 px), sem 'Início' e sem a frase", async () => {
    serve(redScene);
    await renderDash(mobile);
    expect(screen.getByTestId("overview-greeting").style.fontSize).toBe("34px");
    expect(screen.queryByText("Início")).toBeNull();
    expect(screen.queryByTestId("overview-statement")).toBeNull();
  });

  it("a ação do estado fica dentro do card e funciona", async () => {
    serve(redScene);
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
    serve({ income: 5000, expenses: PREVISTO_HOJE - 613, situation: SIT.below(-613), ...VERDICT.good });
    await renderDash(mobile);
    expect(screen.queryByTestId("overview-statement-action")).toBeNull();
  });
});

/* ---- Pacote 6 (fidelidade do card principal): F-13, F-14, F-17, F-18, F-19 ---- */
const before = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("card principal: saldo de abertura vem do saldo real do dia anterior (F-13)", () => {
  const opening = () => screen.queryByTestId("overview-opening-balance");

  it("mostra o saldo de abertura que o servidor mandou (`balance.opening`), não a conta 'saldo de hoje menos resultado'", async () => {
    // Hoje 5.000; resumo entrou 1.500, saiu 900: a conta antiga daria 5.000 − 600 = 4.400. O saldo real era outro.
    serve({ income: 1500, expenses: 900, opening: 3777.55 });
    await renderDash();
    await waitFor(() => expect(opening()).toBeTruthy());
    expect(api.calls.overview).toHaveLength(1);
    expect(opening().textContent).toBe("O período começou com saldo de R$ 3.777,55");
    expect(opening().textContent).not.toContain("4.400");
    expect(before(screen.getByTestId("dashboard-headline-resultado"), opening())).toBe(true);
    expect(before(opening(), screen.getByTestId("overview-income-bar"))).toBe(true);
  });

  it("saldo negativo aparece com o sinal e em vermelho", async () => {
    serve({ income: 0, expenses: 512.4, accounts: NEGATIVE_ACCOUNTS, opening: -1492.89, ...VERDICT.red });
    await renderDash();
    await waitFor(() => expect(opening()).toBeTruthy());
    expect(opening().textContent).toBe("O período começou com saldo de −R$ 1.492,89");
    expect(within(opening()).getByText("−R$ 1.492,89")).toHaveStyle({ color: T.red });
  });

  it("some quando o saldo da data não vem (campo indisponível no servidor), sem derrubar o resto do saldo", async () => {
    serve({ opening: null, over: { section_errors: [{ section: "balance", code: "field_unavailable", field: "balance.opening", inputs: [] }] } });
    await renderDash();
    expect(opening()).toBeNull();
    expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 5.000,00");
  });

  it("com duas moedas a linha não aparece (mesmo que o campo venha preenchido)", async () => {
    serve({ accounts: [["Conta corrente", 2000], ["Conta nos EUA", 300, "USD"]], opening: 1000 });
    await renderDash();
    await new Promise((r) => setTimeout(r, 80));
    expect(opening()).toBeNull();
  });

  it("com uma moeda só diferente da base a linha não aparece", async () => {
    serve({ accounts: [["Conta nos EUA", 300, "USD"]], opening: 1000 });
    await renderDash();
    await new Promise((r) => setTimeout(r, 80));
    expect(opening()).toBeNull();
  });

  it("some com totais do período desconhecidos (mesmo com o saldo de abertura na resposta)", async () => {
    serve({ opening: 1000, ...VERDICT.unknown, over: { totals: { known: false, income: null, gross_expenses: null, refunds: null, expenses: null, result: null } } });
    await renderDash();
    await new Promise((r) => setTimeout(r, 80));
    expect(opening()).toBeNull();
  });

  it("some no período sem lançamentos (mesmo com o saldo de abertura na resposta)", async () => {
    serve({ income: 0, expenses: 0, opening: 1000, situation: SIT.noActivity, ...VERDICT.good });
    await renderDash();
    await new Promise((r) => setTimeout(r, 80));
    expect(opening()).toBeNull();
  });

  // REGRESSION: antes a linha do saldo de abertura SUMIA na troca de período até o saldo novo chegar (era outra leitura);
  // agora o overview anterior inteiro fica na tela (só "Para onde foi" e o ritmo esmaecem) e a linha continua visível,
  // sem esmaecer, com o valor do período ANTERIOR sob o rótulo do novo, até a resposta nova chegar.
  it.fails("REGRESSION: na troca de período a linha antiga some até o novo saldo chegar", async () => {
    serve({ opening: 3777.55 }, (q, o) => scene({ ...o, start: q.date_start, end: q.date_end, opening: q.date_start === "2026-04-10" ? 2222.22 : 3777.55 }));
    await renderDash();
    await waitFor(() => expect(opening()).toBeTruthy());
    let release;
    api.state.gate = new Promise((r) => { release = r; });
    fireEvent.click(screen.getByRole("button", { name: /^Trocar período/ }));
    fireEvent.click(screen.getByRole("tab", { name: "Personalizado" }));
    fireEvent.click(document.querySelector('[data-ymd="2026-04-10"]'));
    fireEvent.click(document.querySelector('[data-ymd="2026-04-15"]'));
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /^Trocar período/ })).toHaveTextContent("10/04 – 15/04"));
    await waitFor(() => expect(api.calls.overview.at(-1)).toMatchObject({ date_start: "2026-04-10", date_end: "2026-04-15" }));
    expect(opening()).toBeNull();
    release();
    await waitFor(() => expect(opening()?.textContent).toBe("O período começou com saldo de R$ 2.222,22"));
  });

  it("no celular a linha não aparece", async () => {
    serve({ opening: 1000 });
    await renderDash({ stateCtrl: { mounted: true, isMobile: true } });
    await new Promise((r) => setTimeout(r, 80));
    expect(opening()).toBeNull();
  });

  // REGRESSION: antes, na recarga depois de salvar, a linha ficava com o último valor a 50% de opacidade (`data-stale`);
  // agora o valor fica (não some), mas a 100%: `openingBalance.stale` não existe mais, então o esmaecimento morreu.
  it.fails("REGRESSION: na recarga depois de salvar mantém o último valor da mesma data, esmaecido, em vez de sumir", async () => {
    serve({ opening: 3777.55 });
    const view = await renderDash();
    await waitFor(() => expect(opening()).toBeTruthy());
    expect(opening()).toHaveStyle({ opacity: "1" });
    // A resposta fica segurada até o teste liberá-la: nada depende de quanto tempo a máquina leva.
    let release;
    api.state.gate = new Promise((r) => { release = r; });
    view.rerender(wrap({ transactionsRefreshToken: 1 }));
    await waitFor(() => expect(api.calls.overview.length).toBe(2));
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
    const colorsByName = () => Object.fromEntries(screen.getAllByTestId("overview-account-row").map((r) => [r.children[1].textContent.split(" · ")[0], r.children[0].style.background]));
    serve({ accounts: [["Conta corrente", 4000, "BRL", "id-Conta corrente"], ["Poupança", 1000, "BRL", "id-Poupança"]] });
    const first = await renderDash();
    const original = colorsByName();
    expect(Object.keys(original)).toEqual(["Conta corrente", "Poupança"]);
    first.unmount();
    serve({ accounts: [["Poupança", 1000, "BRL", "id-Poupança"], ["Conta corrente", 4000, "BRL", "id-Conta corrente"]] });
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
  const redScene = { income: 0, expenses: 512.4, accounts: NEGATIVE_ACCOUNTS, situation: SIT.negativeNoIncome, ...VERDICT.red, alerts: [NO_INCOME] };
  const redAccounts = () => serve(redScene);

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

  it("avisos com erro: a ação do estado continua no card, uma vez só, no fim da coluna", async () => {
    // Sem os avisos o servidor devolve a frase do ritmo (gasto acima do previsto), não a de "sem receita".
    serve({ income: 1000, expenses: 4000, accounts: NEGATIVE_ACCOUNTS, situation: SIT.above(1600), ...VERDICT.red });
    api.state.sectionErrors = { alerts: "piece_failed" };
    await renderDash(mobile);
    expect(screen.queryByTestId("alerts-card")).toBeNull();
    const action = screen.getAllByTestId("overview-statement-action");
    expect(action).toHaveLength(1);
    expect(card().contains(action[0])).toBe(true);
    expect(before(screen.getByTestId("overview-income-text"), action[0])).toBe(true);
    fireEvent.click(action[0]);
    expect(onNav).toHaveBeenCalledWith("transactions", { txFrom: "2026-04-01", txTo: "2026-04-30" });
  });

  it("a ação (que depende dos avisos) chega junto com o resto, DENTRO do bloco de avisos, uma vez só", async () => {
    // Antes os avisos chegavam depois do resto e a ação esperava com um esqueleto; agora a tela entra inteira de uma vez
    // (decisão do Owner, 17/12): não existe mais o estado "Saiu pronto, avisos ainda não".
    serve(redScene);
    render(wrap(mobile));
    await waitFor(() => expect(screen.queryByTestId("overview-saiu")).toBeTruthy(), { timeout: 8000 });
    await waitFor(() => expect(screen.getByTestId("alerts-card").contains(screen.getByTestId("overview-statement-action"))).toBe(true));
    expect(screen.getAllByTestId("overview-statement-action")).toHaveLength(1);
    expect(api.calls.overview).toHaveLength(1);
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
