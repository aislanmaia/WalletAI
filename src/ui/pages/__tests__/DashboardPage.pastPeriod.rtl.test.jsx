/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { BALANCE_TONES, RHYTHM_COLORS } from "../../features/dashboard/overviewTones.js";
import { T } from "../../tokens";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { money } from "../../../test/fakeOverviewApi.js";
import { APRIL_TODAY as FAKE_TODAY, balanceOf, budgetAlert, closingBalanceOf, invoiceAlert, periodApi, situation, unknownBalance } from "../../../test/fakeOverviewScreenB.js";
import { invoiceItem } from "../../../test/fakeOverviewApi.js";
import { deferred, orgGate } from "../../../test/fakeOverviewScreenB.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";

/**
 * Período passado (#381, decisão 14): com o seletor num período ENCERRADO o topo e o card falam
 * desse período — Saldo total do último dia (com a data), começo e fim, frase-resumo sem ação, cor
 * do saldo desse dia — e os avisos seguem sendo os de hoje. API dublada pela rede (MSW) e o hook
 * de dados REAL. Relógio: 15/04/2026; "Período anterior" leva a março (01/03 – 31/03).
 *
 * O servidor entrega o que antes a tela calculava: o saldo do último dia (`balance` com `basis: "end_of_period"`), a frase
 * (`assessment.situation`: `closed_vs_expected` com `diff`, ou `closed_result` com `result`) e a cor do card
 * (`assessment.status`). Cada teste alimenta essas respostas e confere o que a pessoa vê.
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
const TODAY_YMD = "2026-04-15";

/** Contas no formato do servidor: `[[nome, saldo, moeda?]]`, todas no "Banco Principal". */
const accountsOf = (list, prefix = "a") => list.map(([name, balance, currency], i) => ({ id: `${prefix}${i}`, name, institution: "Banco Principal", balance, ...(currency ? { currency } : {}) }));
const sumOf = (list) => list.reduce((s, [, b]) => s + b, 0);
const statusOf = (list) => (sumOf(list) < 0 ? "negative_balance" : "good");

/**
 * Hoje: 4.000 + 1.000. Em 31/03: 2.930 + 380 = 3.310 (e 2.697 em 28/02). Março: entrou 4.800, saiu 4.187.
 * O servidor devolve, para um período ENCERRADO, o saldo do último dia (`balance` com `basis: "end_of_period"`), a frase
 * (`closed_vs_expected` com o `diff`, ou `closed_result` sem renda) e a cor do card (`assessment.status`).
 *
 * @param {object} [o]
 * @param {Array} [o.today]    contas de hoje
 * @param {Array} [o.closing]  contas do último dia do período encerrado
 * @param {object} [o.current] o que muda da resposta do período que contém hoje (mescla)
 * @param {object|Function} [o.past] o que muda da resposta de um período encerrado (mescla; recebe os parâmetros do pedido)
 */
function serve({ today = [["Conta corrente", 4000], ["Poupança", 1000]], closing = [["Conta corrente", 2930], ["Poupança", 380]], current = {}, past = {}, declaredIncome = RENDA, totalIncome = 4800, spent = 4187, over = null, ...options } = {}) {
  const net = spent - (options.refunds ?? 0);
  const closedSituation = declaredIncome != null
    ? situation("closed_vs_expected", { diff: money(net - declaredIncome) })
    : situation("closed_result", { result: money(totalIncome - net) });
  api = periodApi({
    today: TODAY_YMD,
    declaredIncome,
    totalIncome,
    spent,
    ...options,
    over: (q) => {
      const current_ = { balance: balanceOf({ accounts: accountsOf(today), atDate: TODAY_YMD }), assessment: { status: statusOf(today) }, ...current };
      const extra = over ? over(q) : {};
      if (q.date_end >= TODAY_YMD) return { ...current_, ...extra };
      const pastOver = typeof past === "function" ? past(q) : past;
      return {
        balance: closingBalanceOf({ accounts: accountsOf(closing), atDate: q.date_end, opening: 2697 }),
        assessment: { situation: closedSituation, verdict: "good", status: statusOf(closing) },
        // Os avisos são os de hoje, nunca os do período pedido.
        ...(current.alerts ? { alerts: current.alerts } : {}),
        ...extra,
        ...pastOver,
      };
    },
  });
  server.resetHandlers(...api.handlers);
  return api;
}

const props = {
  onNav: vi.fn(),
  stateCtrl: { mounted: true, isMobile: false },
  dataMode: "live",
  organizationId: "org-past",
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
  await waitFor(() => expect(api.calls.overview.length).toBeGreaterThan(0));
  await new Promise((r) => setTimeout(r, 30));
  return view;
}

const asked = (end) => api.calls.overview.some((c) => c.date_end === end);
const goToPreviousMonth = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
  await waitFor(() => expect(asked(AT_MARCH_31)).toBe(true));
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
  it("pede o período de março e mostra o número, a data e a lista desse dia, não os de hoje", async () => {
    serve();
    await renderDash();
    await goToPreviousMonth();
    expect(api.calls.overview.at(-1)).toMatchObject({ date_start: "2026-03-01", date_end: AT_MARCH_31 });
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
    serve();
    await renderDash();
    let release;
    api.state.gate = new Promise((r) => { release = r; });
    fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
    await waitFor(() => expect(asked(AT_MARCH_31)).toBe(true));
    expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 5.000,00");
    expect(screen.getByTestId("overview-card-left-column").style.opacity).toBe("0.55");
    expect(screen.getByTestId("dashboard-headline-saldo-conta").querySelector(".fincla-skel")).toBeNull();
    release();
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 3.310,00"));
    expect(screen.getByTestId("overview-card-left-column").style.opacity).toBe("1");
  });

  it("se o saldo do dia falha, o card não afirma o de hoje nem zero", async () => {
    // O servidor não soube calcular o saldo do dia: `known: false`, sem número, e o estado do card "unknown".
    serve({ past: (q) => ({ balance: unknownBalance(q.date_end), assessment: { situation: null, verdict: "neutral", status: "unknown" } }) });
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
      closing: [["Conta corrente", 2930], ["Conta nos EUA", 300, "USD"]],
      today: [["Conta corrente", 4000], ["Conta nos EUA", 100, "USD"]],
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
    assessment: {
      situation: situation("invoice_due_today", { card_id: 7, invoice_month: "2026-04", amount: money(1638.25), invoice_status: "closed", can_mark_paid: true, card_description: "Principal", brand: "Visa", last4: "4821", short_name_needs_last4: false }, "urgent"),
      verdict: "urgent",
      status: "good",
    },
    invoices_due: {
      state: "has_due",
      card_count: 1,
      failed_card_count: 0,
      items: [invoiceItem({ invoice_month: "2026-04", due_date: "2026-04-15", closing_date: "2026-04-10", amount: money(1638.25), status: "closed", days_until_due: 0, due_soon: true, can_mark_paid: true })],
      total_due_by_currency: [money(1638.25)],
      failed_cards: [],
    },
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
    serve({ current: DUE_TODAY });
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
    // O servidor já manda `reserved: null` num período encerrado; aqui a resposta de março traz a reserva de propósito, para
    // provar que a TELA também não a desenha (é a regra do cliente: a divisão é só de hoje).
    const reserve = { total_available: money(3310), reserved: money(400), available: money(2910), reserve_state: "within_available", reserved_goals: [{ goal_id: "g1", name: "Viagem", amount: money(400) }] };
    serve({
      current: { balance: balanceOf({ accounts: accountsOf([["Conta corrente", 4000], ["Poupança", 1000]]), reserved: 400, atDate: TODAY_YMD }) },
      past: (q) => ({ balance: { ...closingBalanceOf({ accounts: accountsOf([["Conta corrente", 2930], ["Poupança", 380]]), atDate: q.date_end, opening: 2697 }), ...reserve } }),
    });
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
    serve({ closing: [["Conta corrente", -800], ["Poupança", 380]] });
    await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("−R$ 420,00"));
    expect(card()).toHaveAttribute("data-tone", "red");
    expect(card().style.background).toBe(paint("red"));
  });

  it("saldo de hoje negativo e do último dia positivo: o card fica verde", async () => {
    serve({ today: [["Conta corrente", -2000], ["Poupança", 380]] });
    await renderDash();
    expect(card()).toHaveAttribute("data-tone", "red");
    await goToPreviousMonth();
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 3.310,00"));
    expect(card()).toHaveAttribute("data-tone", "green");
    expect(card().style.background).toBe(paint("green"));
  });

  it("a barra da renda segue o ritmo, não o saldo: gastou acima do previsto com saldo positivo", async () => {
    serve({ spent: 5000, totalIncome: 4800 });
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
  it("a recarga depois de salvar mantém a frase; trocar de período mantém o dado anterior (frase e números juntos), esmaecido", async () => {
    serve();
    const view = await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(phrase()).toBe("Março fechou com R$ 613 a menos que o previsto."));
    let release;
    api.state.gate = new Promise((r) => { release = r; });
    const callsBefore = api.calls.overview.length;
    // Salvou uma transação: o token sobe e o MESMO período é lido de novo (segurado pelo teste).
    view.rerender(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...props} transactionsRefreshToken={1} />
      </FinclaPageContext.Provider>,
    );
    await waitFor(() => expect(api.calls.overview.length).toBe(callsBefore + 1));
    expect(phrase()).toBe("Março fechou com R$ 613 a menos que o previsto.");
    release();
    await waitFor(() => expect(screen.getByTestId("period-dim").getAttribute("aria-busy")).toBeNull());
    expect(phrase()).toBe("Março fechou com R$ 613 a menos que o previsto.");
    // Outro período: a frase de março fica junto com os números de março (a resposta é uma só), esmaecida até a nova chegar.
    api.state.gate = new Promise(() => {});
    fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
    await waitFor(() => expect(screen.getByTestId("period-dim")).toHaveAttribute("aria-busy", "true"));
    expect(screen.getByTestId("overview-entrou")).toHaveTextContent("R$ 4.800,00");
    expect(screen.getByTestId("overview-card-left-column").style.opacity).toBe("0.55");
    expect(statement().closest("[style*='opacity']").style.opacity).toBe("0.55");
  });

  it("gastou mais que o previsto: 'Março fechou com R$ 640 a mais que o previsto.', negrito no tom do ritmo", async () => {
    serve({ spent: 5440, totalIncome: 4800 });
    await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(phrase()).toBe("Março fechou com R$ 640 a mais que o previsto."));
    expect(within(statement()).getByText("Março fechou")).toHaveStyle({ color: BALANCE_TONES.red.strong });
  });

  it("sem renda no perfil: 'Março fechou com resultado de R$ 613,00.'", async () => {
    // Sem renda o servidor não manda `closed_vs_expected`: a situação é `closed_result` com o resultado do período.
    serve({ declaredIncome: null });
    await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(phrase()).toBe("Março fechou com resultado de R$ 613,00."));
  });

  it("o topo não tem botão nem link de ação, mesmo com fatura vencendo hoje", async () => {
    serve({
      current: {
        assessment: {
          situation: situation("invoice_due_today", { card_id: 7, invoice_month: "2026-04", amount: money(1638.25), invoice_status: "closed", can_mark_paid: true, card_description: "Principal", brand: "Visa", last4: "4821", short_name_needs_last4: false }, "urgent"),
          verdict: "urgent",
          status: "good",
        },
        invoices_due: {
          state: "has_due",
          card_count: 1,
          failed_card_count: 0,
          items: [invoiceItem({ invoice_month: "2026-04", due_date: "2026-04-15", closing_date: "2026-04-10", amount: money(1638.25), status: "closed", days_until_due: 0, due_soon: true, can_mark_paid: true })],
          total_due_by_currency: [money(1638.25)],
          failed_cards: [],
        },
      },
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
    serve();
    await renderDash();
    await waitFor(() => expect(asked("2026-03-30")).toBe(true));
    expect(api.calls.overview[0]).toMatchObject({ date_start: "2026-03-12", date_end: "2026-03-30" });
    await waitFor(() => expect(statement().textContent).toMatch(/^O período de 12\/03 a 30\/03 fechou/));
    expect(within(statement()).getByText("O período de 12/03 a 30/03 fechou").tagName).toBe("B");
    expect(card()).toHaveTextContent("12/03 – 30/03");
    expect(screen.getByTestId("overview-verdict")).toHaveTextContent("Período encerrado");
    expect(caption()).toHaveTextContent("em 30/03, último dia do período");
  });

  it("período encerrado sem lançamentos: sem frase de resumo (não há texto aprovado), card na cor do saldo", async () => {
    // Sem lançamentos o servidor não manda situação (`situation: null`) e o estado do card segue o saldo do dia.
    serve({ past: { totals: { has_activity: false, income: money(0), gross_expenses: money(0), refunds: money(0), expenses: money(0), result: money(0) }, assessment: { situation: null, verdict: "good", status: "good" } } });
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
      current: {
        alerts: { items: [invoiceAlert({ id: "x1", invoice: { invoice_month: "2026-04", due_date: "2026-04-20", days_until_due: 5 } })], counts: { urgent: 0, attention: 1, on_track: 0 }, all_clear: false, rhythm_row: null, on_track_summary: null },
      },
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

/* ---- r1: resumo velho, aviso de fatura, casos-limite ---- */
const storePeriod = (orgId, start, end) => {
  const prev = JSON.parse(localStorage.getItem("fincla.dashboard.period.v1") || "{}");
  localStorage.setItem("fincla.dashboard.period.v1", JSON.stringify({
    version: 1,
    orgs: { ...(prev.orgs || {}), [orgId]: { presetId: "personalizado", customStart: start, customEnd: end } },
  }));
};

describe("período passado: a frase nunca usa o resumo de outro período ou organização", () => {
  const stmtOrNull = () => screen.queryByTestId("overview-statement")?.textContent ?? "";
  const RESULT_613 = { totals: { income: money(4800), gross_expenses: money(4187), refunds: money(0), expenses: money(4187), result: money(613) }, assessment: { situation: situation("closed_result", { result: money(613) }), verdict: "good", status: "good" } };

  it("trocar de período com o resumo atrasado: nunca 'Março fechou com resultado de R$ 800,00'", async () => {
    // Abril (resumo atual): resultado 800. Março: resultado 613, mas a resposta demora.
    serve({ declaredIncome: null, totalIncome: 1000, spent: 200, past: RESULT_613 });
    await renderDash();
    api.state.delayMs = 300;
    fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
    await waitFor(() => expect(asked(AT_MARCH_31)).toBe(true));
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
    // A organização "org-past" fechou março com 800; a "org-other", com 613.
    const RESULT_800 = { totals: { income: money(1000), gross_expenses: money(200), refunds: money(0), expenses: money(200), result: money(800) }, assessment: { situation: situation("closed_result", { result: money(800) }), verdict: "good", status: "good" } };
    serve({ declaredIncome: null, over: (q) => (q.organization_id === "org-other" ? RESULT_613 : RESULT_800) });
    const wrap = (org) => (
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...props} organizationId={org} />
      </FinclaPageContext.Provider>
    );
    const view = render(wrap("org-past"));
    await waitFor(() => expect(stmtOrNull()).toBe("Março fechou com resultado de R$ 800,00."));
    api.state.delayMs = 300;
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
    serve({ declaredIncome: null, past: RESULT_613 });
    const org = deferred();
    server.use(orgGate(org.promise));
    render(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...props} />
      </FinclaPageContext.Provider>,
    );
    await waitFor(() => expect(asked(AT_MARCH_31)).toBe(true));
    await new Promise((r) => setTimeout(r, 300));
    // Antes da moeda base (esqueleto), nenhuma frase de resumo, mesmo com a resposta já na tela.
    expect(stmtOrNull()).not.toMatch(/fechou/);
    org.resolve();
    await waitFor(() => expect(screen.getByTestId("overview-balance-BRL")).toBeTruthy());
    await waitFor(() => expect(stmtOrNull()).toBe("Março fechou com resultado de R$ 613,00."));
  });
});

// REMOVIDO: "período passado: só as contas que entram no total" (conta com `include_in_total: false` na resposta do dia não
// entrava no Saldo total nem na lista). A regra mora no servidor: `balance.accounts`, `balance.by_currency` e `balance.account_count`
// já vêm só com as contas que entram no total, e o contrato nem traz o `include_in_total` por conta.

describe("período passado: aviso de fatura", () => {
  it("fatura fechada que vence em 5 dias: linha, etiqueta 'hoje, 15/04' e ordem das linhas", async () => {
    serve({
      current: {
        alerts: {
          items: [
            invoiceAlert({ id: "invoice-due-7", invoice: { card_id: 7, card_description: "Principal", invoice_month: "2026-04", due_date: "2026-04-20", days_until_due: 5, amount: money(1638.25) } }),
            budgetAlert({ id: "b1", category: { tag_id: "c1", name: "Lazer", color: "#4C9F70" }, budget: { usage_percent: 82 } }),
          ],
          counts: { urgent: 0, attention: 2, on_track: 0 },
          all_clear: false,
          rhythm_row: null,
          on_track_summary: null,
        },
      },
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
  const EMPTY_TOTALS = { has_activity: false, income: money(0), gross_expenses: money(0), refunds: money(0), expenses: money(0), result: money(0) };

  it("texto do card: 'Nenhum lançamento neste período.'", async () => {
    serve({ past: { totals: EMPTY_TOTALS, assessment: { situation: null, verdict: "good", status: "good" } } });
    await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(screen.getByTestId("overview-no-activity")).toHaveTextContent(/^Nenhum lançamento neste período\.$/));
  });

  it("mês corrente sem lançamentos mantém o convite de hoje", async () => {
    serve({ current: { totals: EMPTY_TOTALS } });
    await renderDash();
    expect(screen.getByTestId("overview-no-activity")).toHaveTextContent("assim que você registrar");
  });

  it("duas moedas: BRL antes de USD, na ordem da tela", async () => {
    // A ordem (moeda base primeiro) é do servidor: `balance.by_currency` já vem ordenado, e a tela a respeita.
    serve({
      closing: [["Conta corrente", 2930], ["Conta nos EUA", 300, "USD"]],
      today: [["Conta corrente", 4000], ["Conta nos EUA", 100, "USD"]],
    });
    await renderDash();
    await goToPreviousMonth();
    await waitFor(() => expect(screen.getByTestId("overview-balance-USD")).toBeTruthy());
    const brl = screen.getByTestId("overview-balance-BRL");
    expect(brl.compareDocumentPosition(screen.getByTestId("overview-balance-USD")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
