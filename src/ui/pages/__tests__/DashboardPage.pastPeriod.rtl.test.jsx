/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { BALANCE_TONES, RHYTHM_COLORS } from "../../features/dashboard/overviewTones.js";
import { T } from "../../tokens";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import {
  FAKE_TODAY,
  apiAccountBalance,
  balanceSummary,
  dashboardApi,
  defaultSummary,
} from "../../../test/fakeDashboardApi.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";

/**
 * Período passado (#381, decisão 14): com o seletor num período ENCERRADO o topo e o card falam
 * desse período — Saldo total do último dia (com a data), começo e fim, frase-resumo sem ação, cor
 * do saldo desse dia — e os avisos seguem sendo os de hoje. API dublada pela rede (MSW) e o hook
 * de dados REAL. Relógio: 15/04/2026; "Período anterior" leva a março (01/03 – 31/03).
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
const AT_MARCH_31 = "2026-03-31";
const AT_FEB_28 = "2026-02-28";

const metas = (list) => list.map(([name], i) => ({ id: `a${i}`, name, type: "checking", institution: "Banco Principal", include_in_total: true }));
const orgBalancesOf = (list, asOf) => ({
  as_of: asOf,
  total: { amount: String(list.reduce((s, [, b]) => s + b, 0)), currency: "BRL" },
  accounts: list.map(([name, balance, currency = "BRL"], i) => apiAccountBalance({ id: `a${i}`, name, balance, currency })),
});

/** Hoje: 4.000 + 1.000. Em 31/03: 2.930 + 380 = 3.310. Em 28/02: 2.697. Março: entrou 4.800, saiu 4.187. */
function serve(overrides = {}) {
  const today = [["Conta corrente", 4000], ["Poupança", 1000]];
  const closing = [["Conta corrente", 2930], ["Poupança", 380]];
  api = dashboardApi({
    summary: { ...defaultSummary(), total_income: 4800, total_expenses: 4187, balance: 613, total_transactions: 9 },
    balanceSummary: balanceSummary(5000),
    orgBalances: orgBalancesOf(today, "2026-04-15T12:00:00"),
    accounts: metas(today),
    orgBalancesAt: { [AT_MARCH_31]: orgBalancesOf(closing, "2026-03-31T23:59:59") },
    balanceAt: { [AT_FEB_28]: balanceSummary(2697) },
    ...overrides,
  });
  server.resetHandlers(...api.handlers);
  return api;
}

const props = {
  onNav: vi.fn(),
  stateCtrl: { mounted: true, isMobile: false },
  dataMode: "live",
  organizationId: "org-past",
  declaredMonthlyIncome: RENDA,
  onNewTx: vi.fn(),
};

async function renderDash(extra = {}) {
  const view = render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage {...props} {...extra} />
    </FinclaPageContext.Provider>,
  );
  await waitFor(() => {
    expect(screen.queryByTestId("overview-accounts")).toBeTruthy();
    expect(screen.queryByText("Carregando resumo…")).toBeNull();
  });
  await waitFor(() => expect(api.calls.alerts.length).toBeGreaterThan(0));
  await new Promise((r) => setTimeout(r, 30));
  return view;
}

const goToPreviousMonth = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
  await waitFor(() => expect(api.calls.orgBalancesAt).toContain(AT_MARCH_31));
};
const squash = (el) => el.textContent.replace(/\s+/g, " ").trim();
const card = () => screen.getByTestId("dashboard-main-card");
const statement = () => screen.getByTestId("overview-statement");
const caption = () => screen.getByTestId("overview-accounts-caption");
const rowTexts = () => screen.getAllByTestId("overview-account-row").map(squash);
const asStored = (prop, value) => {
  const probe = document.createElement("div");
  probe.style[prop] = value;
  return probe.style[prop];
};

describe("período passado: Saldo total do último dia", () => {
  it("pede o saldo por conta em 31/03 e mostra o número, a data e a lista desse dia, não os de hoje", async () => {
    serve();
    await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 3.310,00"));
    expect(caption()).toHaveTextContent("em 31/03, último dia do período · soma de 2 contas");
    expect(rowTexts()).toEqual([
      "Conta corrente · Banco PrincipalR$ 2.930,00",
      "Poupança · Banco PrincipalR$ 380,00",
    ]);
    expect(screen.queryByText("R$ 5.000,00")).toBeNull();
  });

  it("volta ao saldo de hoje, sem 'em DD/MM', ao voltar para o mês corrente", async () => {
    serve();
    await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 3.310,00"));
    fireEvent.click(screen.getByRole("button", { name: "Próximo período" }));
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 5.000,00"));
    expect(caption()).toHaveTextContent("Soma de 2 contas");
    expect(caption().textContent).not.toContain("em 31/03");
    expect(rowTexts()[0]).toContain("R$ 4.000,00");
  });

  // Pacote 1 / ticket 14: na troca de período da MESMA organização o conteúdo anterior fica esmaecido (0,55) até o novo chegar;
  // nunca esqueleto. O número de hoje fica na tela só como o "anterior" esmaecido, nunca como o saldo do período novo.
  it("enquanto o saldo do dia não chega, o saldo anterior fica esmaecido (sem esqueleto) e some quando o do dia chega", async () => {
    serve({ orgBalancesAtDelayMs: 300 });
    await renderDash();
    fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
    await waitFor(() => expect(api.calls.orgBalancesAt).toContain(AT_MARCH_31));
    expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 5.000,00");
    expect(screen.getByTestId("overview-card-left-column").style.opacity).toBe("0.55");
    expect(screen.getByTestId("dashboard-headline-saldo-conta").querySelector(".fincla-skel")).toBeNull();
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 3.310,00"));
    expect(screen.getByTestId("overview-card-left-column").style.opacity).toBe("1");
  });

  it("se o saldo do dia falha, o card não afirma o de hoje nem zero", async () => {
    serve({ orgBalancesAt: { [AT_MARCH_31]: "fail" } });
    await renderDash();
    await goToPreviousMonth();
    await new Promise((r) => setTimeout(r, 80));
    expect(screen.queryByTestId("overview-balance-BRL")).toBeNull();
    expect(screen.getByTestId("dashboard-headline-saldo-conta")).toHaveTextContent("—");
    expect(card()).toHaveAttribute("data-tone", "neutral");
    expect(screen.queryByText("R$ 5.000,00")).toBeNull();
    expect(screen.queryByText("R$ 0,00")).toBeNull();
  });

  it("com duas moedas mostra o saldo do dia por moeda, sem somar", async () => {
    serve({
      orgBalancesAt: { [AT_MARCH_31]: orgBalancesOf([["Conta corrente", 2930], ["Conta nos EUA", 300, "USD"]], "2026-03-31T23:59:59") },
      accounts: [...metas([["Conta corrente"]]), { id: "a1", name: "Conta nos EUA", type: "checking", include_in_total: true }],
      orgBalances: orgBalancesOf([["Conta corrente", 4000], ["Conta nos EUA", 100, "USD"]], "2026-04-15T12:00:00"),
    });
    await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 2.930,00"));
    expect(screen.getByTestId("overview-balance-USD")).toHaveTextContent("US$ 300,00");
    expect(caption()).toHaveTextContent("em 31/03, último dia do período · 2 contas em 2 moedas");
  });
});

describe("período passado no celular", () => {
  const DUE_TODAY = {
    cards: [{ id: 7, description: "Principal", currency: "BRL" }],
    invoices: { 7: { month: "2026-04", due_date: "2026-04-15", status: "closed", total_amount: { amount: "1638.25", currency: "BRL" } } },
  };
  const mobile = () => (
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage {...props} stateCtrl={{ mounted: true, isMobile: true }} />
    </FinclaPageContext.Provider>
  );

  it("o saldo diz de que dia é (sem a lista de contas) e a etiqueta diz 'Mês encerrado'", async () => {
    serve();
    render(mobile());
    await waitFor(() => expect(screen.queryByTestId("overview-balance-BRL")).toBeTruthy());
    expect(screen.queryByTestId("overview-closed-date")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 3.310,00"));
    expect(screen.getByTestId("overview-closed-date")).toHaveTextContent("em 31/03, último dia do período");
    expect(screen.queryByTestId("overview-accounts")).toBeNull();
    expect(screen.getByTestId("overview-verdict")).toHaveTextContent("Mês encerrado");
  });

  it("a ação de hoje (fatura vence hoje) está no card no mês corrente e some no período encerrado", async () => {
    serve(DUE_TODAY);
    render(mobile());
    await waitFor(() => expect(screen.queryByTestId("overview-mobile-action")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 3.310,00"));
    expect(screen.queryByTestId("overview-mobile-action")).toBeNull();
    expect(screen.queryByTestId("overview-statement-action")).toBeNull();
  });
});

describe("período passado: bloco de valores", () => {
  it("etiqueta 'Mês encerrado' no lugar do veredito, título do mês e começo e fim do período", async () => {
    serve();
    await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(screen.getByTestId("overview-opening-balance")).toBeTruthy());
    expect(api.calls.balanceAt).toContain(AT_FEB_28);
    expect(screen.getByTestId("overview-verdict")).toHaveTextContent("Mês encerrado");
    expect(screen.getByTestId("overview-verdict")).not.toHaveTextContent("Bom");
    expect(within(card()).getByText("Março")).toBeTruthy();
    expect(within(card()).queryByText(/de 2026/)).toBeNull();
    expect(squash(screen.getByTestId("overview-opening-balance"))).toBe("O período começou com saldo de R$ 2.697,00 e terminou com R$ 3.310,00");
    expect(screen.getByTestId("overview-entrou")).toHaveTextContent("R$ 4.800,00");
    expect(screen.getByTestId("overview-saiu")).toHaveTextContent("R$ 4.187,00");
    expect(screen.getByTestId("overview-resultado")).toHaveTextContent("+R$ 613,00");
  });

  it("não mostra a divisão do saldo pelas metas (é de hoje), que aparece no mês corrente", async () => {
    serve({ balanceSummary: balanceSummary(5000, { consolidation: { target_currency: "BRL", rates: [], unavailable: null } }), reserved: { totals: [{ currency: "BRL", amount: 400 }], by_account: [{ account_id: "a0", currency: "BRL", amount: 400 }], by_goal: [{ goal_id: "g1", name: "Viagem", currency: "BRL", amount: 400 }] } });
    await renderDash();
    expect(await screen.findByTestId("goal-reserve-breakdown")).toBeTruthy();
    await goToPreviousMonth();
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 3.310,00"));
    expect(screen.queryByTestId("goal-reserve-breakdown")).toBeNull();
  });
});

describe("período passado: cor do card segue o saldo do último dia", () => {
  const paint = (tone) => asStored("background", `radial-gradient(120% 160% at 0% 0%, ${BALANCE_TONES[tone].gradient} 0%, ${T.surface} 55%)`);

  it("saldo de hoje positivo e do último dia negativo: o card fica vermelho", async () => {
    serve({ orgBalancesAt: { [AT_MARCH_31]: orgBalancesOf([["Conta corrente", -800], ["Poupança", 380]], "2026-03-31T23:59:59") } });
    await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("−R$ 420,00"));
    expect(card()).toHaveAttribute("data-tone", "red");
    expect(card().style.background).toBe(paint("red"));
  });

  it("saldo de hoje negativo e do último dia positivo: o card fica verde", async () => {
    serve({ orgBalances: orgBalancesOf([["Conta corrente", -2000], ["Poupança", 380]], "2026-04-15T12:00:00") });
    await renderDash();
    expect(card()).toHaveAttribute("data-tone", "red");
    await goToPreviousMonth();
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 3.310,00"));
    expect(card()).toHaveAttribute("data-tone", "green");
    expect(card().style.background).toBe(paint("green"));
  });

  it("a barra da renda segue o ritmo, não o saldo: gastou acima do previsto com saldo positivo", async () => {
    serve({ summary: { ...defaultSummary(), total_income: 4800, total_expenses: 5000, balance: -200, total_transactions: 9 } });
    await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 3.310,00"));
    expect(card()).toHaveAttribute("data-tone", "green");
    const fill = screen.getByTestId("overview-income-fill");
    expect(fill).toHaveAttribute("data-tone", "amber");
    expect(fill.style.background).toBe(asStored("background", RHYTHM_COLORS.amber));
  });
});

describe("período passado: frase do topo é o resumo do período, sem ação", () => {
  const phrase = () => squash(statement());

  it("gastou menos que o previsto: 'Março fechou com R$ 613 a menos que o previsto.', negrito no tom do ritmo", async () => {
    serve();
    await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(phrase()).toBe("Março fechou com R$ 613 a menos que o previsto."));
    const strong = within(statement()).getByText("Março fechou");
    expect(strong.tagName).toBe("B");
    expect(strong).toHaveStyle({ color: BALANCE_TONES.green.strong });
  });

  // SPEC 13b 4.2: salvar uma transação recarrega o resumo; a frase do mês fechado NÃO some nesse intervalo.
  it("a recarga depois de salvar mantém a frase; trocar de período a esconde até o resumo novo chegar", async () => {
    serve();
    const view = await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(phrase()).toBe("Março fechou com R$ 613 a menos que o previsto."));
    let release;
    api.state.gates = { summary: new Promise((r) => { release = r; }) };
    // Salvou uma transação: o token sobe e o resumo do MESMO período é lido de novo (segurado pelo teste).
    view.rerender(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...props} transactionsRefreshToken={1} />
      </FinclaPageContext.Provider>,
    );
    await waitFor(() => expect(api.calls.summary).toBeGreaterThan(2));
    expect(phrase()).toBe("Março fechou com R$ 613 a menos que o previsto.");
    release();
    await waitFor(() => expect(screen.getByTestId("period-dim").getAttribute("aria-busy")).toBeNull());
    expect(phrase()).toBe("Março fechou com R$ 613 a menos que o previsto.");
    // Outro período: o resumo de março não pode ficar sobre os números de fevereiro.
    api.state.gates = { summary: new Promise(() => {}) };
    fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
    await waitFor(() => expect(screen.queryByText(/Março fechou/)).toBeNull());
  });

  it("gastou mais que o previsto: 'Março fechou com R$ 640 a mais que o previsto.', negrito no tom do ritmo", async () => {
    serve({ summary: { ...defaultSummary(), total_income: 4800, total_expenses: 5440, balance: -640, total_transactions: 9 } });
    await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(phrase()).toBe("Março fechou com R$ 640 a mais que o previsto."));
    expect(within(statement()).getByText("Março fechou")).toHaveStyle({ color: BALANCE_TONES.red.strong });
  });

  it("sem renda no perfil: 'Março fechou com resultado de R$ 613,00.'", async () => {
    serve();
    await renderDash({ declaredMonthlyIncome: null });
    await goToPreviousMonth();
    await waitFor(() => expect(phrase()).toBe("Março fechou com resultado de R$ 613,00."));
  });

  it("o topo não tem botão nem link de ação, mesmo com fatura vencendo hoje", async () => {
    serve({
      cards: [{ id: 7, description: "Principal", currency: "BRL" }],
      invoices: { 7: { month: "2026-04", due_date: "2026-04-15", status: "closed", total_amount: { amount: "1638.25", currency: "BRL" } } },
    });
    await renderDash();
    expect(screen.queryByTestId("overview-statement-action")).toBeTruthy();
    await goToPreviousMonth();
    await waitFor(() => expect(phrase()).toBe("Março fechou com R$ 613 a menos que o previsto."));
    expect(screen.queryByTestId("overview-statement-action")).toBeNull();
    expect(within(statement()).queryByRole("button")).toBeNull();
  });

  it("intervalo que não é mês inteiro: 'O período de 12/03 a 30/03 fechou …'", async () => {
    localStorage.setItem("fincla.dashboard.period.v1", JSON.stringify({
      version: 1,
      orgs: { "org-past": { presetId: "personalizado", customStart: "2026-03-12", customEnd: "2026-03-30" } },
    }));
    serve({
      orgBalancesAt: { "2026-03-30": orgBalancesOf([["Conta corrente", 2930], ["Poupança", 380]], "2026-03-30T23:59:59") },
      balanceAt: { "2026-03-11": balanceSummary(2697) },
    });
    await renderDash();
    await waitFor(() => expect(api.calls.orgBalancesAt).toContain("2026-03-30"));
    await waitFor(() => expect(statement().textContent).toMatch(/^O período de 12\/03 a 30\/03 fechou/));
    expect(within(statement()).getByText("O período de 12/03 a 30/03 fechou").tagName).toBe("B");
    expect(card()).toHaveTextContent("12/03 – 30/03");
    expect(screen.getByTestId("overview-verdict")).toHaveTextContent("Período encerrado");
    expect(caption()).toHaveTextContent("em 30/03, último dia do período");
  });

  it("período encerrado sem lançamentos: sem frase de resumo (não há texto aprovado), card na cor do saldo", async () => {
    serve({ summary: { ...defaultSummary(), total_income: 0, total_expenses: 0, balance: 0, total_transactions: 0 } });
    await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 3.310,00"));
    expect(screen.queryByTestId("overview-statement")).toBeNull();
    expect(card()).toHaveAttribute("data-tone", "green");
    expect(screen.getByTestId("overview-no-activity")).toBeTruthy();
  });
});

describe("período passado: avisos continuam, marcados como de hoje", () => {
  it("rótulo AVISOS junto da etiqueta 'hoje, 15/04', e o aviso de hoje na lista", async () => {
    serve({
      alerts: [{ id: "x1", type: "invoice_due", level: "attention", invoice: { card_name: "Principal", days_until_due: 5 } }],
    });
    await renderDash();
    expect(screen.queryByTestId("alerts-today-label")).toBeNull();
    expect(screen.queryByTestId("alerts-section-label")).toBeNull();
    await goToPreviousMonth();
    await waitFor(() => expect(screen.getByTestId("alerts-today-label")).toBeTruthy());
    expect(screen.getByTestId("alerts-today-label")).toHaveTextContent("hoje, 15/04");
    expect(screen.getByTestId("alerts-today-label")).toHaveStyle({ background: T.ink });
    expect(screen.getByTestId("alerts-section-label")).toHaveTextContent("Avisos");
  });
});

/* ---- r1: resumo velho, include_in_total, aviso de fatura, casos-limite ---- */
const storePeriod = (orgId, start, end) => {
  const prev = JSON.parse(localStorage.getItem("fincla.dashboard.period.v1") || "{}");
  localStorage.setItem("fincla.dashboard.period.v1", JSON.stringify({
    version: 1,
    orgs: { ...(prev.orgs || {}), [orgId]: { presetId: "personalizado", customStart: start, customEnd: end } },
  }));
};

describe("período passado: a frase nunca usa o resumo de outro período ou organização", () => {
  const stmtOrNull = () => screen.queryByTestId("overview-statement")?.textContent ?? "";

  it("trocar de período com o resumo atrasado: nunca 'Março fechou com resultado de R$ 800,00'", async () => {
    // Abril (resumo atual): resultado 800. Março: resultado 613, mas a resposta demora.
    serve({ summary: { ...defaultSummary(), total_income: 1000, total_expenses: 200, balance: 800, total_transactions: 3 } });
    await renderDash({ declaredMonthlyIncome: null });
    api.state.delayMs = 300;
    api.state.summary = { ...defaultSummary(), total_income: 4800, total_expenses: 4187, balance: 613, total_transactions: 9 };
    fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
    await waitFor(() => expect(api.calls.orgBalancesAt).toContain(AT_MARCH_31));
    const seen = [];
    // `Date` está congelado pelo relógio do teste: conta as voltas em vez de medir o tempo.
    for (let i = 0; i < 70; i++) {
      seen.push(stmtOrNull());
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(seen.some((t) => t.includes("800,00"))).toBe(false);
    expect(seen.at(-1)).toBe("Março fechou com resultado de R$ 613,00.");
  });

  it("trocar de organização: nunca o resultado da outra", async () => {
    storePeriod("org-past", "2026-03-01", "2026-03-31");
    storePeriod("org-other", "2026-03-01", "2026-03-31");
    serve({ summary: { ...defaultSummary(), total_income: 1000, total_expenses: 200, balance: 800, total_transactions: 3 } });
    const wrap = (org) => (
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...props} organizationId={org} declaredMonthlyIncome={null} />
      </FinclaPageContext.Provider>
    );
    const view = render(wrap("org-past"));
    await waitFor(() => expect(stmtOrNull()).toBe("Março fechou com resultado de R$ 800,00."));
    api.state.delayMs = 300;
    api.state.summary = { ...defaultSummary(), total_income: 4800, total_expenses: 4187, balance: 613, total_transactions: 9 };
    view.rerender(wrap("org-other"));
    const seen = [];
    // `Date` está congelado pelo relógio do teste: conta as voltas em vez de medir o tempo.
    for (let i = 0; i < 70; i++) {
      seen.push(stmtOrNull());
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(seen.some((t) => t.includes("800,00"))).toBe(false);
    expect(seen.at(-1)).toBe("Março fechou com resultado de R$ 613,00.");
  });

  it("sem a moeda base conhecida não há frase de resumo", async () => {
    storePeriod("org-past", "2026-03-01", "2026-03-31");
    serve({ orgDelayMs: 500 });
    render(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...props} declaredMonthlyIncome={null} />
      </FinclaPageContext.Provider>,
    );
    await waitFor(() => expect(api.calls.orgBalancesAt).toContain(AT_MARCH_31));
    // Antes da moeda base e do saldo do dia (esqueleto), nenhuma frase de resumo.
    expect(stmtOrNull()).not.toMatch(/fechou/);
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toBeTruthy());
    await waitFor(() => expect(stmtOrNull()).toBe("Março fechou com resultado de R$ 613,00."));
  });
});

describe("período passado: só as contas que entram no total", () => {
  it("conta fora do total na resposta do dia não entra no Saldo total nem na lista", async () => {
    const closing = {
      ...orgBalancesOf([["Conta corrente", 2930], ["Poupança", 380]], "2026-03-31T23:59:59"),
    };
    closing.accounts.push(apiAccountBalance({ id: "a9", name: "Conta fora", balance: 9999, include: false }));
    serve({ orgBalancesAt: { [AT_MARCH_31]: closing } });
    await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 3.310,00"));
    expect(caption()).toHaveTextContent("soma de 2 contas");
    expect(rowTexts().join("|")).not.toContain("Conta fora");
    expect(screen.queryByText(/13\.309,00/)).toBeNull();
  });
});

describe("período passado: aviso de fatura pelo caminho real das faturas", () => {
  it("fatura fechada que vence em 5 dias: linha, etiqueta 'hoje, 15/04' e ordem das linhas", async () => {
    const PRINCIPAL = { id: 7, public_id: "00000000-0000-4000-8000-000000000007", description: "Principal", brand: "Visa", last4: "4821", currency: "BRL" };
    serve({
      cards: [PRINCIPAL],
      closedInvoices: { 7: { "2026-04": { month: "2026-04", due_date: "2026-04-20", closing_date: "2026-04-10", status: "closed", is_overdue: false, paid_date: null, total_amount: { amount: "1638.25", currency: "BRL" } } } },
      alerts: [{ id: "b1", type: "budget_near_limit", level: "attention", category: { id: "c1", name: "Lazer" }, budget: { usage_percent: 82 } }],
    });
    await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(screen.getByTestId("alerts-today-label")).toBeTruthy());
    await waitFor(() => expect(screen.getAllByTestId("alerts-line").map(squash)[0]).toBe("AtençãoFatura do Principal vence em 5 dias"));
    expect(screen.getByTestId("alerts-today-label")).toHaveTextContent("hoje, 15/04");
    const lines = screen.getAllByTestId("alerts-line").map(squash);
    expect(lines[0]).toBe("AtençãoFatura do Principal vence em 5 dias");
    expect(lines[1]).toContain("Lazer");
    const label = screen.getByTestId("alerts-section-label");
    expect(label.compareDocumentPosition(screen.getAllByTestId("alerts-line")[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("período passado sem lançamentos e duas moedas", () => {
  it("texto do card: 'Nenhum lançamento neste período.'", async () => {
    serve({ summary: { ...defaultSummary(), total_income: 0, total_expenses: 0, balance: 0, total_transactions: 0 } });
    await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(screen.getByTestId("overview-no-activity")).toHaveTextContent(/^Nenhum lançamento neste período\.$/));
  });

  it("mês corrente sem lançamentos mantém o convite de hoje", async () => {
    serve({ summary: { ...defaultSummary(), total_income: 0, total_expenses: 0, balance: 0, total_transactions: 0 } });
    await renderDash();
    expect(screen.getByTestId("overview-no-activity")).toHaveTextContent("assim que você registrar");
  });

  it("duas moedas: BRL antes de USD, na ordem da tela", async () => {
    serve({
      orgBalancesAt: { [AT_MARCH_31]: orgBalancesOf([["Conta nos EUA", 300, "USD"], ["Conta corrente", 2930]], "2026-03-31T23:59:59") },
      accounts: [{ id: "a0", name: "Conta nos EUA", type: "checking", include_in_total: true }, { id: "a1", name: "Conta corrente", type: "checking", include_in_total: true }],
      orgBalances: orgBalancesOf([["Conta nos EUA", 100, "USD"], ["Conta corrente", 4000]], "2026-04-15T12:00:00"),
    });
    await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(screen.getByTestId("overview-balance-USD")).toBeTruthy());
    const brl = screen.getByTestId("overview-balance-BRL");
    expect(brl.compareDocumentPosition(screen.getByTestId("overview-balance-USD")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
