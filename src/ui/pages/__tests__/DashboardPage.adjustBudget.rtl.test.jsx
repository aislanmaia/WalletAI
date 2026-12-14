/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { FAKE_TODAY, apiAccountBalance, balanceSummary, dashboardApi, defaultSummary } from "../../../test/fakeDashboardApi.js";
import contract from "../../../api/__fixtures__/overview_alerts.example.json";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";

/**
 * "Ajustar orçamento" a partir do aviso (#377), com a API dublada pela rede (MSW) e o hook de
 * dados REAL. O servidor de mentira guarda o limite e o devolve nos avisos, para provar que o
 * card e a gaveta mostram o limite novo sem recarregar a página.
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

const LAZER = contract.overview_alerts.alerts[1];
const LAZER_TAG = LAZER.category.tag_id;
const SPENT = 516;
const ADJUST = "Ajustar orçamento de Lazer";

const money = (amount) => ({ amount: Number(amount).toFixed(2), currency: "BRL" });

/** O aviso do Lazer com o limite que o servidor de mentira guarda agora. */
function lazerAlert(limit) {
  const usage = Math.round((SPENT / limit) * 100);
  return {
    ...LAZER,
    budget: { ...LAZER.budget, limit: money(limit), remaining: money(limit - SPENT), usage_percent: usage },
  };
}

function budgetRow(state) {
  return {
    id: "b-lazer",
    organization_id: "org-adjust",
    tag_id: LAZER_TAG,
    tag_name: "Lazer",
    tag_color: null,
    amount: money(state.limit),
    base_amount: money(state.base),
    month_limit: state.monthLimit ? { month: "2026-04", amount: money(state.monthLimit) } : null,
    period_type: "monthly",
    is_active: true,
    spent_amount: money(SPENT),
    remaining_amount: money(state.limit - SPENT),
    usage_percent: 0,
    status: "ok",
    created_at: "2026-01-01T00:00:00",
    updated_at: "2026-01-01T00:00:00",
    start_date: null,
    end_date: null,
  };
}

/** Limite do Lazer R$ 600; `put`/`patch` registram o que chegou, na ordem. */
function serve({ budgets = "ok", putStatus = 200, patchStatus = 200, deleteStatus = 204, activeMonthLimit = null, budgetsDelayMs = 0 } = {}) {
  // `activeMonthLimit`: o orçamento já começa com um ajuste do mês (limite normal 600).
  const state = { limit: activeMonthLimit ?? 600, base: 600, monthLimit: activeMonthLimit };
  const log = [];
  const api = dashboardApi({
    summary: { ...defaultSummary(), total_income: 1000, total_expenses: 400, balance: 600, total_transactions: 3 },
    balanceSummary: balanceSummary(5000),
    orgBalances: {
      as_of: "2026-04-15T12:00:00",
      total: { amount: "5000", currency: "BRL" },
      accounts: [apiAccountBalance({ id: "a0", name: "Conta corrente", balance: 5000, currency: "BRL" })],
    },
    accounts: [{ id: "a0", name: "Conta corrente", type: "checking", institution: "Banco", include_in_total: true }],
    alerts: [LAZER],
  });
  server.resetHandlers(
    http.get("*/v1/overview/alerts", ({ request }) => {
      log.push({ call: "GET alerts", today: new URL(request.url).searchParams.get("today") });
      const alert = lazerAlert(state.limit);
      return HttpResponse.json({
        organization_id: "org",
        as_of_date: "2026-04-15",
        period_start: "2026-04-01",
        period_end: "2026-04-30",
        days_remaining: 16,
        alerts: [alert],
        counts: { urgent: 0, attention: 1, on_track: 0 },
        highest_budget_usage_percent: alert.budget.usage_percent,
      });
    }),
    http.get("*/v1/budgets", async ({ request }) => {
      if (budgetsDelayMs) await delay(budgetsDelayMs);
      log.push({ call: "GET budgets", today: new URL(request.url).searchParams.get("today") });
      if (budgets === "down") return HttpResponse.json({ detail: "fora do ar" }, { status: 503 });
      const rows = budgets === "none" ? [] : [budgetRow(state)];
      return HttpResponse.json({ budgets: rows, summary: { total_budgeted: 0, total_spent: 0, total_remaining: 0, budgets_exceeded: 0, budgets_warning: 0, budgets_ok: 0 } });
    }),
    http.put("*/v1/budgets/:id/month-limits/:month", async ({ request, params }) => {
      const body = await request.json();
      const org = new URL(request.url).searchParams.get("organization_id");
      log.push({ call: "PUT month-limit", id: params.id, month: params.month, org, body });
      if (putStatus !== 200) return HttpResponse.json({ detail: "falhou" }, { status: putStatus });
      state.monthLimit = Number(body.amount);
      state.limit = Number(body.amount);
      return HttpResponse.json(budgetRow(state));
    }),
    http.patch("*/v1/budgets/:id", async ({ request, params }) => {
      const body = await request.json();
      const org = new URL(request.url).searchParams.get("organization_id");
      log.push({ call: "PATCH budget", id: params.id, org, body, today: new URL(request.url).searchParams.get("today") });
      if (patchStatus !== 200) return HttpResponse.json({ detail: "falhou" }, { status: patchStatus });
      // Regra do contrato (budget_service.update): só um valor DIFERENTE do normal é "limite novo" e
      // apaga o ajuste do mês; reenviar o mesmo valor preserva o ajuste.
      if (Number(body.amount) !== state.base) {
        state.base = Number(body.amount);
        state.limit = Number(body.amount);
        state.monthLimit = null;
      }
      return HttpResponse.json(budgetRow(state));
    }),
    http.delete("*/v1/budgets/:id/month-limits/:month", ({ request, params }) => {
      const org = new URL(request.url).searchParams.get("organization_id");
      log.push({ call: "DELETE month-limit", id: params.id, month: params.month, org });
      if (deleteStatus !== 204) return HttpResponse.json({ detail: "falhou" }, { status: deleteStatus });
      if (state.monthLimit === null) return HttpResponse.json({ detail: "sem ajuste" }, { status: 404 });
      state.monthLimit = null;
      state.limit = state.base;
      return new HttpResponse(null, { status: 204 });
    }),
    ...api.handlers,
  );
  return { state, log };
}

async function renderDash(extra = {}) {
  render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: false }} dataMode="live" organizationId="org-adjust" declaredMonthlyIncome={4800} onNewTx={vi.fn()} {...extra} />
    </FinclaPageContext.Provider>,
  );
  await screen.findByTestId("alerts-card");
}

const norm = (el) => el.textContent.replace(/\s+/g, " ").trim();
const cardLines = () => screen.getAllByTestId("alerts-line").map(norm);

// Tocar na linha do aviso no card abre o detalhe dele ("Ver detalhes" abre a lista).
const openLazer = () => fireEvent.click(screen.getByText(/Lazer em/, { selector: "[data-testid=alerts-line] *" }));

async function openAdjust() {
  openLazer();
  const drawerOrSheet = await screen.findByTestId("alert-detail");
  fireEvent.click(await within(drawerOrSheet).findByRole("button", { name: "Ajustar orçamento" }));
  return screen.findByRole("dialog", { name: ADJUST });
}

const writeLimit = (dialog, value) => fireEvent.change(within(dialog).getByLabelText("Novo limite mensal"), { target: { value } });

describe("Ajustar orçamento a partir do aviso", () => {
  it("a janela mostra o limite de hoje, o gasto do mês e a pílula da média, e o campo vem com o limite atual", async () => {
    serve();
    await renderDash();
    const dialog = await openAdjust();
    expect(norm(dialog)).toContain("Hoje: R$ 600 por mês · gasto em abril: R$ 516");
    expect(within(dialog).getByRole("button", { name: "Sua média: R$ 577" })).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Novo limite mensal")).toHaveValue("600");
    expect(within(dialog).getByRole("button", { name: "Salvar" })).toBeEnabled();
    expect(within(dialog).getAllByRole("radio").map((r) => r.closest("label").textContent)).toEqual(["Só abril", "Abril em diante"]);
    expect(within(dialog).getByRole("radio", { name: "Só abril" })).toBeChecked();
  });

  it("'Só abril': PUT no mês do período com o valor digitado, sem PATCH; o card e o detalhe mostram o limite novo sem recarregar", async () => {
    const { log } = serve();
    await renderDash();
    expect(cardLines()).toContain("AtençãoLazer em 86% do orçamento");
    const dialog = await openAdjust();
    writeLimit(dialog, "700");
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: ADJUST })).toBeNull());
    await waitFor(() => expect(cardLines()).toContain("AtençãoLazer em 74% do orçamento"));
    expect(screen.getByTestId("alert-limit")).toHaveTextContent("R$ 700");
    const writes = log.filter((l) => !String(l.call).startsWith("GET"));
    expect(writes).toEqual([{ call: "PUT month-limit", id: "b-lazer", month: "2026-04", org: "org-adjust", body: { amount: 700 } }]);
    // A leitura dos avisos veio DEPOIS da gravação.
    const putAt = log.findIndex((l) => l.call === "PUT month-limit");
    expect(log.slice(putAt + 1).some((l) => l.call === "GET alerts" && l.today === "2026-04-15")).toBe(true);
  });

  it("'Abril em diante': PATCH {amount} no orçamento, sem PUT de mês; o aviso mostra o limite novo", async () => {
    const { log, state } = serve();
    await renderDash();
    const dialog = await openAdjust();
    writeLimit(dialog, "750,50");
    fireEvent.click(within(dialog).getByRole("radio", { name: "Abril em diante" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: ADJUST })).toBeNull());
    await waitFor(() => expect(screen.getByTestId("alert-limit")).toHaveTextContent("R$ 751"));
    expect(log.filter((l) => l.call === "PUT month-limit")).toEqual([]);
    expect(log.filter((l) => l.call === "PATCH budget")).toEqual([{ call: "PATCH budget", id: "b-lazer", org: "org-adjust", body: { amount: 750.5 }, today: "2026-04-15" }]);
    // O orçamento é lido com a data LOCAL de hoje (a mesma do aviso).
    expect(log.some((l) => l.call === "GET budgets" && l.today === "2026-04-15")).toBe(true);
    expect(state.base).toBe(750.5);
  });

  it("tocar em 'Sua média' preenche o campo e o PUT sai com a média", async () => {
    const { log } = serve();
    await renderDash();
    const dialog = await openAdjust();
    fireEvent.click(within(dialog).getByRole("button", { name: "Sua média: R$ 577" }));
    expect(within(dialog).getByLabelText("Novo limite mensal")).toHaveValue("577");
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: ADJUST })).toBeNull());
    expect(log.filter((l) => l.call === "PUT month-limit").map((l) => l.body)).toEqual([{ amount: 577 }]);
  });

  it("média com centavos preenche com centavos ('577,50') e o PUT sai com 577.5", async () => {
    const { log } = serve();
    server.use(http.get("*/v1/overview/alerts", () => HttpResponse.json({
      organization_id: "org", as_of_date: "2026-04-15", period_start: "2026-04-01", period_end: "2026-04-30", days_remaining: 16,
      alerts: [{ ...LAZER, budget: { ...LAZER.budget, average: money(577.5) } }], counts: { urgent: 0, attention: 1, on_track: 0 }, highest_budget_usage_percent: 86,
    })));
    await renderDash();
    const dialog = await openAdjust();
    fireEvent.click(within(dialog).getByRole("button", { name: /Sua média/ }));
    expect(within(dialog).getByLabelText("Novo limite mensal")).toHaveValue("577,50");
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: ADJUST })).toBeNull());
    expect(log.filter((l) => l.call === "PUT month-limit").map((l) => l.body)).toEqual([{ amount: 577.5 }]);
  });

  it("sem média no aviso a pílula não aparece", async () => {
    serve();
    const sem = { ...LAZER, budget: { ...LAZER.budget, average: null } };
    server.use(http.get("*/v1/overview/alerts", () => HttpResponse.json({
      organization_id: "org", as_of_date: "2026-04-15", period_start: "2026-04-01", period_end: "2026-04-30", days_remaining: 16,
      alerts: [sem], counts: { urgent: 0, attention: 1, on_track: 0 }, highest_budget_usage_percent: 86,
    })));
    await renderDash();
    const dialog = await openAdjust();
    expect(within(dialog).queryByRole("button", { name: /Sua média/ })).toBeNull();
  });

  it("salvar sem mexer no campo grava o limite atual (campo pré-preenchido)", async () => {
    const { log } = serve();
    await renderDash();
    const dialog = await openAdjust();
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: ADJUST })).toBeNull());
    expect(log.filter((l) => l.call === "PUT month-limit").map((l) => l.body)).toEqual([{ amount: 600 }]);
  });

  it("Cancelar não grava nada nem relê os avisos", async () => {
    const { log } = serve();
    await renderDash();
    const dialog = await openAdjust();
    const readsBefore = log.filter((l) => l.call === "GET alerts").length;
    writeLimit(dialog, "999");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog", { name: ADJUST })).toBeNull();
    expect(screen.getByTestId("alert-limit")).toHaveTextContent("R$ 600");
    expect(log.filter((l) => l.call === "PUT month-limit" || l.call === "PATCH budget")).toEqual([]);
    expect(log.filter((l) => l.call === "GET alerts")).toHaveLength(readsBefore);
  });

  it("Esc fecha só a janela (a gaveta continua) e não grava", async () => {
    const { log } = serve();
    await renderDash();
    const dialog = await openAdjust();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: ADJUST })).toBeNull();
    expect(screen.getByTestId("alert-detail")).toBeInTheDocument();
    expect(log.some((l) => l.call === "PUT month-limit" || l.call === "PATCH budget")).toBe(false);
  });

  it("valor inválido (zero ou texto) não deixa salvar", async () => {
    serve();
    await renderDash();
    const dialog = await openAdjust();
    for (const v of ["0", "abc", ""]) {
      writeLimit(dialog, v);
      expect(within(dialog).getByRole("button", { name: "Salvar" })).toBeDisabled();
    }
    writeLimit(dialog, "1");
    expect(within(dialog).getByRole("button", { name: "Salvar" })).toBeEnabled();
  });

  it("se a gravação falha, a janela fica aberta com o aviso e o limite não muda", async () => {
    const { log } = serve({ putStatus: 500 });
    await renderDash();
    const dialog = await openAdjust();
    writeLimit(dialog, "700");
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Não foi possível salvar. Tente de novo.");
    expect(screen.getByRole("dialog", { name: ADJUST })).toBeInTheDocument();
    expect(screen.getByTestId("alert-limit")).toHaveTextContent("R$ 600");
    expect(log.filter((l) => l.call === "PUT month-limit")).toHaveLength(1);
    // Dá para tentar de novo.
    expect(within(dialog).getByRole("button", { name: "Salvar" })).toBeEnabled();
  });

  it("sem orçamento da categoria (ou com a leitura fora do ar) o botão não aparece", async () => {
    serve({ budgets: "none" });
    await renderDash();
    openLazer();
    const detail = await screen.findByTestId("alert-detail");
    await within(detail).findByRole("button", { name: "Ver lançamentos de Lazer" });
    await new Promise((r) => setTimeout(r, 0));
    expect(within(detail).queryByRole("button", { name: "Ajustar orçamento" })).toBeNull();
    cleanup();
    serve({ budgets: "down" });
    await renderDash();
    openLazer();
    const detail2 = await screen.findByTestId("alert-detail");
    await within(detail2).findByRole("button", { name: "Ver lançamentos de Lazer" });
    await new Promise((r) => setTimeout(r, 0));
    expect(within(detail2).queryByRole("button", { name: "Ajustar orçamento" })).toBeNull();
  });

  it("as ações só aparecem quando a leitura dos orçamentos termina, juntas e na ordem (nada se desloca depois)", async () => {
    serve({ budgetsDelayMs: 150 });
    await renderDash();
    openLazer();
    const detail = await screen.findByTestId("alert-detail");
    expect(within(detail).queryByTestId("alert-actions")).toBeNull();
    expect(within(detail).queryByRole("button", { name: /Ver lançamentos/ })).toBeNull();
    const actions = await within(detail).findByTestId("alert-actions");
    expect(within(actions).getAllByRole("button").map(norm)).toEqual(["Ajustar orçamento", "Ver lançamentos de Lazer"]);
  });

  it("'Ajustar orçamento' vem antes de 'Ver lançamentos' no detalhe", async () => {
    serve();
    await renderDash();
    openLazer();
    const detail = await screen.findByTestId("alert-detail");
    await within(detail).findByRole("button", { name: "Ajustar orçamento" });
    const actions = within(within(detail).getByTestId("alert-actions")).getAllByRole("button").map(norm);
    expect(actions).toEqual(["Ajustar orçamento", "Ver lançamentos de Lazer"]);
  });

  it("no celular a decisão vem em folha, com 'Daqui em diante' e teclado numérico", async () => {
    const { log } = serve();
    await renderDash({ stateCtrl: { mounted: true, isMobile: true } });
    const dialog = await openAdjust();
    expect(norm(dialog)).toContain("Hoje: R$ 600 · gasto em abril: R$ 516");
    expect(within(dialog).queryByText("Vale para")).toBeNull();
    expect(within(dialog).getAllByRole("button", { pressed: true }).map(norm)).toEqual(["Só abril"]);
    expect(within(dialog).getByRole("button", { name: "Daqui em diante", pressed: false })).toBeInTheDocument();
    const field = within(dialog).getByLabelText("Novo limite mensal");
    expect(field).toHaveAttribute("inputmode", "decimal");
    writeLimit(dialog, "800");
    fireEvent.click(within(dialog).getByRole("button", { name: "Daqui em diante" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: ADJUST })).toBeNull());
    expect(log.filter((l) => l.call === "PATCH budget").map((l) => l.body)).toEqual([{ amount: 800 }]);
  });
});

describe("ajuste do mês já ativo e 'daqui em diante'", () => {
  const monthLimits = (log) => log.filter((l) => /month-limit|PATCH/.test(l.call)).map((l) => `${l.call} ${l.month ?? ""} ${l.body ? JSON.stringify(l.body) : ""}`.trim());

  it("ajuste ativo + 'daqui em diante' com o valor NORMAL: só apaga o ajuste (DELETE), sem PATCH, e o limite volta ao normal", async () => {
    const { log, state } = serve({ activeMonthLimit: 400 });
    await renderDash();
    const dialog = await openAdjust();
    expect(within(dialog).getByLabelText("Novo limite mensal")).toHaveValue("400");
    writeLimit(dialog, "600");
    fireEvent.click(within(dialog).getByRole("radio", { name: "Abril em diante" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: ADJUST })).toBeNull());
    expect(monthLimits(log)).toEqual(["DELETE month-limit 2026-04"]);
    expect(state.limit).toBe(600);
    expect(state.monthLimit).toBeNull();
    await waitFor(() => expect(screen.getByTestId("alert-limit")).toHaveTextContent("R$ 600"));
  });

  it("ajuste ativo + 'daqui em diante' com valor DIFERENTE: um PATCH (o servidor apaga o ajuste junto)", async () => {
    const { log, state } = serve({ activeMonthLimit: 400 });
    await renderDash();
    const dialog = await openAdjust();
    writeLimit(dialog, "900");
    fireEvent.click(within(dialog).getByRole("radio", { name: "Abril em diante" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: ADJUST })).toBeNull());
    expect(monthLimits(log)).toEqual(['PATCH budget  {"amount":900}']);
    expect(state).toMatchObject({ base: 900, limit: 900, monthLimit: null });
  });

  it("sem ajuste ativo o 'daqui em diante' nunca chama DELETE", async () => {
    const { log } = serve();
    await renderDash();
    const dialog = await openAdjust();
    writeLimit(dialog, "600");
    fireEvent.click(within(dialog).getByRole("radio", { name: "Abril em diante" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: ADJUST })).toBeNull());
    expect(log.some((l) => l.call === "DELETE month-limit")).toBe(false);
  });

  it("se o DELETE falha, a janela fica aberta com o erro e o card segue no estado real (ajuste ainda valendo)", async () => {
    const { log, state } = serve({ activeMonthLimit: 400, deleteStatus: 500 });
    await renderDash();
    const dialog = await openAdjust();
    writeLimit(dialog, "600");
    fireEvent.click(within(dialog).getByRole("radio", { name: "Abril em diante" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Não foi possível salvar. Tente de novo.");
    expect(screen.getByRole("dialog", { name: ADJUST })).toBeInTheDocument();
    expect(state.monthLimit).toBe(400);
    // O estado real foi relido depois do erro.
    const deleteAt = log.findIndex((l) => l.call === "DELETE month-limit");
    expect(log.slice(deleteAt + 1).some((l) => l.call === "GET alerts")).toBe(true);
  });
});

describe("período de outro mês", () => {
  it("com o seletor em março, o ajuste 'só este mês' é do mês do aviso (abril): PUT .../2026-04 e rótulo 'Só abril'", async () => {
    localStorage.setItem(
      "fincla.dashboard.period.v1",
      JSON.stringify({ version: 1, orgs: { "org-adjust": { presetId: "mes_passado", customStart: "2026-03-01", customEnd: "2026-03-31" } } }),
    );
    const { log } = serve();
    await renderDash();
    const dialog = await openAdjust();
    expect(within(dialog).getByRole("radio", { name: "Só abril" })).toBeChecked();
    writeLimit(dialog, "650");
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: ADJUST })).toBeNull());
    expect(log.filter((l) => l.call === "PUT month-limit").map((l) => [l.month, l.body])).toEqual([["2026-04", { amount: 650 }]]);
  });
});

describe("teclado da janela", () => {
  it("Tab no último controle volta ao primeiro, e Shift+Tab no primeiro vai ao último", async () => {
    serve();
    await renderDash();
    const dialog = await openAdjust();
    const salvar = within(dialog).getByRole("button", { name: "Salvar" });
    const campo = within(dialog).getByLabelText("Novo limite mensal");
    salvar.focus();
    fireEvent.keyDown(salvar, { key: "Tab" });
    expect(campo).toHaveFocus();
    fireEvent.keyDown(campo, { key: "Tab", shiftKey: true });
    expect(salvar).toHaveFocus();
  });

  it("Tab com o foco fora da janela traz o foco para dentro", async () => {
    serve();
    await renderDash();
    const dialog = await openAdjust();
    document.body.focus();
    fireEvent.keyDown(document.body, { key: "Tab" });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("no celular, Esc fecha só a folha de ajuste (depois da animação) e a gaveta continua", async () => {
    const { log } = serve();
    await renderDash({ stateCtrl: { mounted: true, isMobile: true } });
    await openAdjust();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: ADJUST })).toBeNull(), { timeout: 2000 });
    expect(screen.getByTestId("alert-detail")).toBeInTheDocument();
    expect(log.some((l) => l.call === "PUT month-limit" || l.call === "PATCH budget")).toBe(false);
  });
});
