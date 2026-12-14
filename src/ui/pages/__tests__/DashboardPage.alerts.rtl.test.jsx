/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setupServer } from "msw/node";
import { HttpResponse, delay, http } from "msw";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { FAKE_TODAY, apiAccountBalance, balanceSummary, dashboardApi, defaultSummary } from "../../../test/fakeDashboardApi.js";
import contract from "../../../api/__fixtures__/overview_alerts.example.json";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";

/**
 * Card de avisos, gaveta e detalhe (#376), com a API dublada pela rede (MSW) e o hook de dados
 * REAL. Os avisos vêm do exemplo canônico do contrato (`overview_alerts.example.json`): a ordem
 * que o servidor manda é a que a tela mostra.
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
  onNav.mockClear();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const ALL = contract.overview_alerts.alerts;
const [DELIVERY, LAZER, ALIMENTACAO, RESULTADO, EM_DIA] = ALL;
const LAZER_TAG = LAZER.category.tag_id;
const MORADIA_TAG = EM_DIA.on_track_categories[0].category.tag_id;

const onNav = vi.fn();
const baseProps = {
  onNav,
  stateCtrl: { mounted: true, isMobile: false },
  dataMode: "live",
  organizationId: "org-alerts",
  declaredMonthlyIncome: 4800,
  onNewTx: vi.fn(),
};

function serve(overrides = {}) {
  api = dashboardApi({
    summary: { ...defaultSummary(), total_income: 1000, total_expenses: 400, balance: 600, total_transactions: 3 },
    balanceSummary: balanceSummary(5000),
    orgBalances: {
      as_of: "2026-04-15T12:00:00",
      total: { amount: "5000", currency: "BRL" },
      accounts: [apiAccountBalance({ id: "a0", name: "Conta corrente", balance: 5000, currency: "BRL" })],
    },
    accounts: [{ id: "a0", name: "Conta corrente", type: "checking", institution: "Banco", include_in_total: true }],
    alerts: ALL,
    ...overrides,
  });
  server.resetHandlers(...api.handlers);
}

async function renderDash(props = {}) {
  render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage {...baseProps} {...props} />
    </FinclaPageContext.Provider>,
  );
  await screen.findByTestId("alerts-card");
}

const lines = () => screen.getAllByTestId("alerts-line").map((l) => l.textContent.replace(/\s+/g, " ").trim());
const norm = (el) => el.textContent.replace(/\s+/g, " ").trim();
const openCard = () => fireEvent.click(screen.getByTestId("alerts-card"));

const RITMO_BOM = "BomGastou R$ 2.000 a menos que o previsto até hoje";

describe("avisos dentro do card principal", () => {
  it("ficam na coluna da direita do card principal, abaixo da barra da renda; não há card separado", async () => {
    serve();
    await renderDash();
    const main = screen.getByTestId("dashboard-main-card");
    const block = within(main).getByTestId("alerts-card");
    const bar = within(main).getByTestId("overview-income-bar");
    expect(bar.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByTestId("alerts-card")).toHaveLength(1);
  });

  it("no celular ficam abaixo da barra e antes da ação do estado", async () => {
    serve({ summary: { ...defaultSummary(), total_income: 0, total_expenses: 512.4, balance: -512.4, total_transactions: 3 } });
    await renderDash({ stateCtrl: { mounted: true, isMobile: true } });
    const block = screen.getByTestId("alerts-card");
    const bar = screen.getByTestId("overview-income-bar");
    expect(bar.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const action = screen.queryByTestId("overview-mobile-action");
    if (action) expect(block.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("card de avisos", () => {
  it("da mais grave para a menos grave: no máximo 3 linhas na ordem do servidor, o ritmo Bom (a menos grave) vira +1 e UMA linha resumo do Em dia fecha o card", async () => {
    serve();
    await renderDash();
    expect(lines()).toEqual([
      "UrgenteDelivery passou R$ 140 do limite",
      "AtençãoLazer em 86% do orçamento",
      "AtençãoAlimentação subiu 38%",
      "Bom2 pontos em dia: resultado e 2 categorias",
    ]);
    expect(screen.getByTestId("alerts-more")).toHaveTextContent("+1 aviso");
    expect(screen.getByRole("button", { name: /Ver todos os avisos/ })).toBeInTheDocument();
    expect(api.calls.alerts[0].today).toBe("2026-04-15");
  });

  it("o '+N' diz o nível do que ficou de fora", async () => {
    const extra = { ...LAZER, id: "budget_near_limit:x", category: { ...LAZER.category, tag_id: "x", name: "Viagem" } };
    serve({ alerts: [DELIVERY, LAZER, ALIMENTACAO, extra, RESULTADO] });
    await renderDash();
    expect(lines().slice(0, 3)).toEqual([
      "UrgenteDelivery passou R$ 140 do limite",
      "AtençãoLazer em 86% do orçamento",
      "AtençãoAlimentação subiu 38%",
    ]);
    // A 4ª linha (Atenção) e o ritmo Bom ficam de fora: 3 linhas, o fecho do Em dia e "+2".
    expect(screen.getByTestId("alerts-more")).toHaveTextContent("+2 avisos");
    expect(lines()[3]).toBe("Bom1 ponto em dia: resultado");
    expect(lines()).toHaveLength(4);
  });

  it("a linha do ritmo segue o tom do ritmo: Atenção (âmbar) e Urgente (vermelho) com 'a mais'", async () => {
    serve({ summary: { ...defaultSummary(), total_income: 1000, total_expenses: 2500, balance: -1500, total_transactions: 3 } });
    await renderDash();
    // O ritmo entra na posição do nível dele: Atenção vem depois do Urgente do servidor.
    expect(lines().slice(0, 2)).toEqual(["UrgenteDelivery passou R$ 140 do limite", "AtençãoGastou R$ 100 a mais que o previsto até hoje"]);
    cleanup();
    serve({ summary: { ...defaultSummary(), total_income: 1000, total_expenses: 3000, balance: -2000, total_transactions: 3 } });
    await renderDash();
    expect(lines()[0]).toBe("UrgenteGastou R$ 600 a mais que o previsto até hoje");
  });

  it("sem renda a linha do ritmo não aparece", async () => {
    serve();
    await renderDash({ declaredMonthlyIncome: null });
    expect(lines()[0]).toBe("UrgenteDelivery passou R$ 140 do limite");
    expect(screen.queryByText(/que o previsto/)).toBeNull();
  });

  it("não mostra a etiqueta 'hoje' com o período em andamento", async () => {
    serve();
    await renderDash();
    expect(screen.queryByTestId("alerts-today-label")).toBeNull();
  });

  it("com um período encerrado escolhido os avisos ganham 'hoje, DD/MM', e a etiqueta some ao voltar ao período atual", async () => {
    localStorage.setItem(
      "fincla.dashboard.period.v1",
      JSON.stringify({ version: 1, orgs: { "org-alerts": { presetId: "mes_passado", customStart: "2026-03-01", customEnd: "2026-03-31" } } }),
    );
    serve();
    await renderDash();
    expect(screen.getByTestId("alerts-today-label")).toHaveTextContent("hoje, 15/04");
    expect(lines().some((l) => l.includes("Delivery passou R$ 140 do limite"))).toBe(true);
    const trigger = screen.getAllByRole("button", { expanded: false }).find((b) => /mês passado|mês ant|mar/i.test(b.textContent + b.getAttribute("aria-label")));
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /Este mês/ }));
    await waitFor(() => expect(screen.queryByTestId("alerts-today-label")).toBeNull());
  });

  it.each([
    ["seis_meses", "2026-04-01", "2026-04-15"],
    ["personalizado", "2026-05-02", "2026-05-20"],
    ["personalizado", "2026-03-20", "2026-04-10"],
  ])("a etiqueta 'hoje' também aparece quando o período não é o mês corrente em andamento (%s %s a %s)", async (presetId, customStart, customEnd) => {
    localStorage.setItem("fincla.dashboard.period.v1", JSON.stringify({ version: 1, orgs: { "org-alerts": { presetId, customStart, customEnd } } }));
    serve();
    await renderDash();
    expect(screen.getByTestId("alerts-today-label")).toHaveTextContent("hoje, 15/04");
  });

  it("com período encerrado a linha do ritmo não aparece; o resto do bloco e a etiqueta ficam", async () => {
    localStorage.setItem(
      "fincla.dashboard.period.v1",
      JSON.stringify({ version: 1, orgs: { "org-alerts": { presetId: "mes_passado", customStart: "2026-03-01", customEnd: "2026-03-31" } } }),
    );
    serve();
    await renderDash();
    expect(screen.queryByText(/previsto até hoje/)).toBeNull();
    expect(screen.getByTestId("alerts-today-label")).toHaveTextContent("hoje, 15/04");
    expect(lines()).toEqual([
      "UrgenteDelivery passou R$ 140 do limite",
      "AtençãoLazer em 86% do orçamento",
      "AtençãoAlimentação subiu 38%",
      "Bom2 pontos em dia: resultado e 2 categorias",
    ]);
  });

  it("sem avisos o positivo é o conteúdo; o card continua clicável com 'Ver detalhes' e a gaveta abre com 'Em dia'", async () => {
    serve({ alerts: [], highestBudgetUsage: 55 });
    await renderDash();
    expect(lines()).toEqual([RITMO_BOM, "BomTodos os orçamentos abaixo de 70%"]);
    // O card em si não é um botão (nada interativo dentro de outro): as linhas e o rodapé é que são.
    expect(screen.getByTestId("alerts-card")).not.toHaveAttribute("role");
    // Duas linhas no card (ritmo + positivo): "Ver todos os avisos" abre a lista.
    expect(screen.getByRole("button", { name: /Ver todos os avisos/ })).toBeInTheDocument();
    openCard();
    const drawer = await screen.findByTestId("alerts-drawer");
    expect(within(drawer).getByRole("heading", { level: 3, name: "Em dia · 2" })).toBeInTheDocument();
    expect(within(drawer).getAllByTestId("alerts-row").map(norm)).toEqual(["BomGastou R$ 2.000 a menos que o previsto até hoje", "BomTodos os orçamentos abaixo de 70%"]);
  });

  it("sem orçamentos não afirma 'abaixo de 70%'", async () => {
    serve({ alerts: [], highestBudgetUsage: null });
    await renderDash();
    expect(screen.getByTestId("alerts-positive")).toHaveTextContent("Nada pede atenção hoje");
  });

  it("só 'Em dia': ritmo e positivo na lista (sem a linha resumo), e o card abre a lista", async () => {
    serve({ alerts: [RESULTADO, EM_DIA], highestBudgetUsage: 40 });
    await renderDash();
    expect(lines()).toEqual([RITMO_BOM, "BomTodos os orçamentos abaixo de 70%"]);
    openCard();
    expect(await screen.findByText("Toque num aviso para ver o detalhe")).toBeInTheDocument();
  });
});

describe("gaveta A", () => {
  it("o card inteiro abre a lista por nível, na ordem do servidor e sem botões nas linhas", async () => {
    serve();
    await renderDash();
    openCard();
    const drawer = await screen.findByTestId("alerts-drawer");
    expect(within(drawer).getByRole("heading", { name: "Avisos de abril" })).toBeInTheDocument();
    const headings = within(drawer).getAllByRole("heading", { level: 3 }).map(norm);
    expect(headings).toEqual(["Urgente · 1", "Atenção · 2", "Em dia · 3"]);
    const rows = within(drawer).getAllByTestId("alerts-row").map(norm);
    expect(rows).toEqual([
      "UrgenteDelivery passou R$ 140 do limite",
      "AtençãoLazer em 86% do orçamento",
      "AtençãoAlimentação subiu 38%",
      "BomGastou R$ 2.000 a menos que o previsto até hoje",
      "BomResultado do mês +R$ 2.080",
      "Bom2 categorias no nível de sempre",
    ]);
    // Só o ✕ do cabeçalho é botão: as linhas não têm botões.
    expect(within(drawer).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toContain("Fechar");
    for (const row of within(drawer).getAllByTestId("alerts-row")) expect(within(row).queryByRole("button")).toBeNull();
    // O 'Bom' do ritmo também tem detalhe: a linha é tocável como as outras.
    expect(within(drawer).getAllByTestId("alerts-row")[3]).toHaveAttribute("role", "button");
  });

  it("Esc fecha a gaveta e o foco volta ao botão do card que a abriu", async () => {
    serve();
    await renderDash();
    const footer = screen.getByRole("button", { name: /Ver todos os avisos/ });
    footer.focus();
    fireEvent.click(footer);
    await screen.findByTestId("alerts-drawer");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("alerts-drawer")).toBeNull());
    expect(document.activeElement).toBe(footer);
  });

  it("tocar num aviso de orçamento abre o detalhe na mesma gaveta, com os números e os maiores lançamentos", async () => {
    serve();
    await renderDash();
    openCard();
    fireEvent.click(await screen.findByText("Lazer em", { exact: false, selector: "[data-testid=alerts-row] *" }));
    const detail = await screen.findByTestId("alert-detail");
    expect(within(detail).getByTestId("alert-spent")).toHaveTextContent("R$ 516");
    expect(within(detail).getByTestId("alert-limit")).toHaveTextContent("R$ 600");
    expect(within(detail).getByTestId("alert-remaining")).toHaveTextContent("R$ 84");
    expect(within(detail).getByTestId("alert-days")).toHaveTextContent("86% usado · faltam 10 dias · cerca de R$ 8 por dia");
    expect(within(detail).getAllByTestId("alert-largest-tx").map(norm)).toEqual([
      "Show · 14 novR$ 180,00",
      "Bar · 9 novR$ 126,00",
      "Cinema · 3 novR$ 64,00",
    ]);
    expect(within(detail).getAllByRole("button").map(norm)).toEqual(["Avisos", "Tentar de novo", "Ver lançamentos de Lazer"]);
    // (o "Tentar de novo" é do histórico dos meses: a API de orçamentos está fora do ar neste teste.)
    // A mesma gaveta: continua um só diálogo.
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("orçamento estourado mostra quanto passou em vez de 'Ainda cabe'", async () => {
    serve();
    await renderDash();
    openCard();
    fireEvent.click((await screen.findAllByTestId("alerts-row"))[0]);
    const detail = await screen.findByTestId("alert-detail");
    expect(within(detail).getByTestId("alert-over")).toHaveTextContent("R$ 140");
    expect(within(detail).queryByTestId("alert-remaining")).toBeNull();
    expect(within(detail).getByTestId("alert-days")).toHaveTextContent("128% do orçamento · 3 lançamentos · média de R$ 213 por lançamento");
  });

  it("orçamento com tendência não repete a média numa linha à parte (a prancha C não tem)", async () => {
    serve();
    await renderDash();
    openCard();
    fireEvent.click((await screen.findAllByTestId("alerts-row"))[0]);
    const detail = await screen.findByTestId("alert-detail");
    expect(within(detail).queryByTestId("alert-trend")).toBeNull();
  });

  it("orçamento sem tendência não mostra a linha de média", async () => {
    serve();
    await renderDash();
    openCard();
    fireEvent.click((await screen.findAllByTestId("alerts-row"))[1]);
    const detail = await screen.findByTestId("alert-detail");
    expect(within(detail).getByTestId("alert-days")).toBeInTheDocument();
    expect(within(detail).queryByTestId("alert-trend")).toBeNull();
  });

  it("'‹ Avisos' volta à lista", async () => {
    serve();
    await renderDash();
    openCard();
    fireEvent.click((await screen.findAllByTestId("alerts-row"))[1]);
    fireEvent.click(within(await screen.findByTestId("alert-detail")).getByRole("button", { name: "Avisos" }));
    expect(await screen.findAllByTestId("alerts-row")).toHaveLength(6);
    expect(screen.queryByTestId("alert-detail")).toBeNull();
  });

  it("'Ver lançamentos' abre Transações com a categoria e o período do aviso", async () => {
    serve();
    await renderDash();
    openCard();
    fireEvent.click((await screen.findAllByTestId("alerts-row"))[1]);
    fireEvent.click(await screen.findByRole("button", { name: "Ver lançamentos de Lazer" }));
    expect(onNav).toHaveBeenCalledTimes(1);
    expect(onNav).toHaveBeenCalledWith("transactions", { filterCat: LAZER_TAG, txFrom: "2026-04-01", txTo: "2026-04-30" });
    await waitFor(() => expect(screen.queryByTestId("alerts-drawer")).toBeNull());
  });

  it("com 2 ou mais linhas no card (contando as 'Bom'), 'Ver todos os avisos' e o card abrem a LISTA", async () => {
    serve({ alerts: [LAZER, RESULTADO, EM_DIA] });
    await renderDash();
    expect(lines()).toHaveLength(3);
    fireEvent.click(screen.getByText("Ver todos os avisos"));
    expect((await screen.findAllByRole("heading", { level: 3 })).map(norm)).toEqual(["Atenção · 1", "Em dia · 3"]);
    expect(screen.queryByTestId("alert-detail")).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("alerts-drawer")).toBeNull());
    openCard();
    expect(await screen.findByText("Toque num aviso para ver o detalhe")).toBeInTheDocument();
  });

  it("card com Urgente + Bom (2 linhas): 'Ver todos os avisos' abre a lista; a linha Bom abre o detalhe do ritmo e a do Urgente o dela", async () => {
    serve({ alerts: [DELIVERY] });
    await renderDash();
    expect(lines()).toEqual(["UrgenteDelivery passou R$ 140 do limite", RITMO_BOM]);
    fireEvent.click(screen.getByText("Ver todos os avisos"));
    expect((await screen.findAllByRole("heading", { level: 3 })).map(norm)).toEqual(["Urgente · 1", "Em dia · 1"]);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("alerts-drawer")).toBeNull());
    fireEvent.click(screen.getAllByTestId("alerts-line")[1]);
    const rhythm = await screen.findByTestId("alert-detail");
    // renda 4.800, 15 de 30 dias, gasto 400: previsão 400 ÷ 15 × 30 = R$ 800, sobra R$ 4.000.
    expect(within(rhythm).getByRole("heading", { level: 3 })).toHaveTextContent("Mês deve fechar dentro da renda");
    expect(within(rhythm).getByTestId("alert-forecast")).toHaveTextContent("R$ 800");
    expect(within(rhythm).getByTestId("alert-income")).toHaveTextContent("R$ 4.800");
    expect(within(rhythm).getByTestId("alert-diff")).toHaveTextContent("R$ 4.000");
    fireEvent.click(within(rhythm).getByRole("button", { name: "Avisos" }));
    fireEvent.click((await screen.findAllByTestId("alerts-row"))[0]);
    expect(within(await screen.findByTestId("alert-detail")).getByTestId("alert-over")).toBeInTheDocument();
  });

  it("com UMA linha só no card, tocar no card ou em 'Ver detalhes' abre direto o detalhe; '‹ Avisos' leva à lista", async () => {
    serve({ alerts: [LAZER] });
    await renderDash({ declaredMonthlyIncome: null });
    expect(lines()).toEqual(["AtençãoLazer em 86% do orçamento"]);
    fireEvent.click(screen.getByText("Ver detalhes"));
    const detail = await screen.findByTestId("alert-detail");
    expect(within(detail).getByTestId("alert-spent")).toHaveTextContent("R$ 516");
    fireEvent.click(within(detail).getByRole("button", { name: "Avisos" }));
    expect((await screen.findAllByRole("heading", { level: 3 })).map(norm)).toEqual(["Atenção · 1"]);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("alerts-drawer")).toBeNull());
    openCard();
    expect(await screen.findByTestId("alert-detail")).toBeInTheDocument();
  });

  it("uma linha só e é o positivo: o detalhe lista cada orçamento com o % usado (maior primeiro)", async () => {
    serve({ alerts: [], highestBudgetUsage: 55 });
    const row = (id, tag, name, spent, limit, pct) => ({
      id, organization_id: "org-alerts", tag_id: tag, tag_name: name, tag_color: null,
      amount: { amount: String(limit), currency: "BRL" }, base_amount: { amount: String(limit), currency: "BRL" }, month_limit: null,
      period_type: "monthly", is_active: true, spent_amount: { amount: String(spent), currency: "BRL" },
      remaining_amount: { amount: String(limit - spent), currency: "BRL" }, usage_percent: pct, status: "ok",
      created_at: "2026-01-01T00:00:00", updated_at: "2026-01-01T00:00:00", start_date: null, end_date: null,
    });
    server.use(http.get("*/v1/budgets", () => HttpResponse.json({
      budgets: [row("b1", "t-a", "Mercado", 100, 500, 20), row("b2", "t-b", "Lazer", 330, 600, 55), row("b3", "t-c", "Transporte", 90, 300, 30)],
      summary: { total_budgeted: 0, total_spent: 0, total_remaining: 0, budgets_exceeded: 0, budgets_warning: 0, budgets_ok: 3 },
    })));
    await renderDash({ declaredMonthlyIncome: null });
    expect(lines()).toEqual(["BomTodos os orçamentos abaixo de 70%"]);
    fireEvent.click(screen.getByText("Ver detalhes"));
    const detail = await screen.findByTestId("alert-detail");
    await waitFor(() => expect(within(detail).getAllByTestId("alert-budget-usage")).toHaveLength(3));
    expect(within(detail).getAllByTestId("alert-budget-usage").map(norm)).toEqual([
      "Lazer55% · R$ 330 de R$ 600",
      "Transporte30% · R$ 90 de R$ 300",
      "Mercado20% · R$ 100 de R$ 500",
    ]);
    fireEvent.click(within(detail).getAllByTestId("alert-budget-usage")[0]);
    expect(onNav).toHaveBeenCalledWith("transactions", { filterCat: "t-b", txFrom: "2026-04-01", txTo: "2026-04-30" });
  });

  it("tocar numa linha do card abre o detalhe dela na mesma gaveta; '‹ Avisos' leva à lista", async () => {
    serve();
    await renderDash();
    fireEvent.click(screen.getAllByTestId("alerts-line")[1]);
    const detail = await screen.findByTestId("alert-detail");
    expect(within(detail).getByTestId("alert-spent")).toHaveTextContent("R$ 516");
    expect(screen.getAllByTestId("alerts-drawer")).toHaveLength(1);
    fireEvent.click(within(detail).getByRole("button", { name: "Avisos" }));
    expect((await screen.findAllByRole("heading", { level: 3 })).map(norm)).toEqual(["Urgente · 1", "Atenção · 2", "Em dia · 3"]);
  });

  it("toda linha do card abre o próprio detalhe: o ritmo abre o detalhe do ritmo e o resumo abre os itens do Em dia", async () => {
    // Só 2 avisos: o ritmo cabe nas 3 linhas (com 3 avisos ele é o "+1").
    serve({ alerts: ALL.filter((a) => a.id !== "budget_near_limit:Lazer:BRL" && a.type !== "category_above_average") });
    await renderDash();
    const all = screen.getAllByTestId("alerts-line");
    fireEvent.click(all.find((l) => l.textContent.includes("Gastou R$")));
    expect(await screen.findByTestId("alert-forecast")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("alerts-drawer")).toBeNull());
    fireEvent.click(screen.getAllByTestId("alerts-line").find((l) => l.textContent.includes("pontos em dia")));
    const detail = await screen.findByTestId("alert-detail");
    expect(within(detail).getByRole("heading", { level: 3 })).toHaveTextContent("2 pontos em dia");
    expect(within(detail).getAllByTestId("alert-summary-item").map(norm)).toEqual(["Resultado do mês +R$ 2.080", "2 categorias no nível de sempre"]);
  });

  it("acessibilidade: cada linha do card é um <button> com nome, que abre o próprio detalhe com Enter e com Espaço; o rodapé é outro botão", async () => {
    serve();
    await renderDash();
    const card = screen.getByTestId("alerts-card");
    expect(card).not.toHaveAttribute("role");
    expect(card).not.toHaveAttribute("tabindex");
    const lineButtons = screen.getAllByTestId("alerts-line");
    for (const line of lineButtons) {
      expect(line.tagName).toBe("BUTTON");
      expect(line).toHaveClass("fincla-press");
      expect(line).toHaveAccessibleName(/\S/);
      // Fundo inline venceria o :hover/:active da classe (medido no navegador): a cor de fundo vem só do CSS.
      expect(line.style.background).toBe("");
      expect(line.style.backgroundColor).toBe("");
    }
    // Nada interativo dentro de outro.
    expect(card.querySelectorAll("button button, [role=button] button, button [role=button]")).toHaveLength(0);
    expect(within(card).getAllByRole("button")).toHaveLength(lineButtons.length + 1);
    const footer = within(card).getByRole("button", { name: /Ver todos os avisos/ });
    expect(footer).toHaveClass("fincla-press");
    expect(footer.style.background).toBe("");

    const user = userEvent.setup();
    lineButtons[1].focus();
    await user.keyboard("{Enter}");
    expect(await within(await screen.findByTestId("alerts-drawer")).findByTestId("alert-detail")).toHaveTextContent("Lazer em 86% do orçamento");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("alerts-drawer")).toBeNull());
    lineButtons[2].focus();
    await user.keyboard(" ");
    expect(await within(await screen.findByTestId("alerts-drawer")).findByTestId("alert-detail")).toHaveTextContent("Alimentação subiu 38%");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("alerts-drawer")).toBeNull());
    footer.focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByText("Toque num aviso para ver o detalhe")).toBeInTheDocument();
  });

  it("clicar no espaço vazio do card continua abrindo pelo contêiner (a lista, com 2 ou mais linhas)", async () => {
    serve();
    await renderDash();
    openCard();
    expect(await screen.findByText("Toque num aviso para ver o detalhe")).toBeInTheDocument();
  });

  it("decisão 18, caso do cético: sem renda, 1 Atenção + resultado do mês são 2 linhas ('1 ponto em dia' conta), então abre a LISTA", async () => {
    serve({ alerts: [LAZER, RESULTADO] });
    await renderDash({ declaredMonthlyIncome: null });
    expect(lines()).toEqual(["AtençãoLazer em 86% do orçamento", "Bom1 ponto em dia: resultado"]);
    expect(screen.getByRole("button", { name: /Ver todos os avisos/ })).toBeInTheDocument();
    expect(screen.queryByText("Ver detalhes")).toBeNull();
    openCard();
    expect(await screen.findByText("Toque num aviso para ver o detalhe")).toBeInTheDocument();
    expect(screen.queryByTestId("alert-detail")).toBeNull();
    expect((await screen.findAllByRole("heading", { level: 3 })).map(norm)).toEqual(["Atenção · 1", "Em dia · 1"]);
  });

  it("com 2 linhas, tocar na 2ª ('Todos os orçamentos abaixo de 70%') abre o detalhe dela, não a lista", async () => {
    serve({ alerts: [], highestBudgetUsage: 55 });
    await renderDash();
    expect(lines()).toEqual([RITMO_BOM, "BomTodos os orçamentos abaixo de 70%"]);
    fireEvent.click(screen.getAllByTestId("alerts-line")[1]);
    const detail = await screen.findByTestId("alert-detail");
    expect(within(detail).getByRole("heading", { level: 3 })).toHaveTextContent("Todos os orçamentos abaixo de 70%");
    expect(screen.queryByText("Toque num aviso para ver o detalhe")).toBeNull();
  });

  it("'Em dia' abre as categorias com o gasto e a média; tocar numa abre os lançamentos dela", async () => {
    serve();
    await renderDash();
    openCard();
    fireEvent.click((await screen.findAllByTestId("alerts-row"))[5]);
    const detail = await screen.findByTestId("alert-detail");
    expect(norm(detail)).toContain("Gasto de abril até hoje · média de ago a out");
    expect(within(detail).getAllByTestId("alert-ontrack-category").map(norm)).toEqual([
      "MoradiaR$ 1.800 · média R$ 1.800",
      "SaúdeR$ 210 · média R$ 230",
    ]);
    expect(within(detail).queryByTestId("alert-actions")).toBeNull();
    fireEvent.click(within(detail).getAllByTestId("alert-ontrack-category")[0]);
    expect(onNav).toHaveBeenCalledWith("transactions", { filterCat: MORADIA_TAG, txFrom: "2026-04-01", txTo: "2026-04-30" });
  });

  it("categoria acima da média mostra gasto, média, diferença e a nota (sem maiores lançamentos: a prancha A não tem)", async () => {
    serve();
    await renderDash();
    openCard();
    fireEvent.click((await screen.findAllByTestId("alerts-row"))[2]);
    const detail = await screen.findByTestId("alert-detail");
    expect(within(detail).getByTestId("alert-spent")).toHaveTextContent("R$ 414");
    expect(within(detail).getByTestId("alert-average")).toHaveTextContent("R$ 300");
    expect(within(detail).getByTestId("alert-diff")).toHaveTextContent("+R$ 114");
    expect(within(detail).getByTestId("alert-note")).toHaveTextContent("Comparação com a média de agosto a outubro.");
    expect(within(detail).queryByTestId("alert-largest-tx")).toBeNull();
  });

  it("no celular a gaveta é a folha que sobe de baixo", async () => {
    serve();
    await renderDash({ stateCtrl: { mounted: true, isMobile: true } });
    openCard();
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("Avisos de abril")).toBeInTheDocument();
    expect(within(sheet).getAllByTestId("alerts-row")).toHaveLength(6);
  });
});

describe("avisos de renda", () => {
  it("gasto acima da renda e sem receita têm frase própria e detalhe sem ações", async () => {
    serve({ alerts: contract.income_alerts.alerts });
    await renderDash();
    expect(lines().slice(0, 2).map((l) => l.replace(/^(Urgente|Atenção)/, ""))).toEqual([
      "Gastos passaram R$ 500 da sua renda",
      "Nenhuma receita neste mês até agora",
    ]);
    openCard();
    fireEvent.click((await screen.findAllByTestId("alerts-row"))[0]);
    const detail = await screen.findByTestId("alert-detail");
    expect(within(detail).getByTestId("alert-income")).toHaveTextContent("R$ 6.000");
    expect(within(detail).getByTestId("alert-spent")).toHaveTextContent("R$ 6.500");
    expect(within(detail).queryByTestId("alert-actions")).toBeNull();
  });
});

describe("aviso de fatura e fonte única das faturas (#374)", () => {
  const PRINCIPAL = { id: 7, public_id: "00000000-0000-4000-8000-000000000007", description: "Principal", brand: "Visa", last4: "4821", currency: "BRL", credit_limit: { amount: "4000.00", currency: "BRL" }, available_limit: { amount: "2000.00", currency: "BRL" }, limit_usage_percent: 50 };
  const closedApril = (due) => ({ month: "2026-04", due_date: due, closing_date: "2026-04-10", status: "closed", is_overdue: false, paid_date: null, total_amount: { amount: "1638.25", currency: "BRL" } });
  const withInvoice = (due, extra = {}) => ({ cards: [PRINCIPAL], closedInvoices: { 7: { "2026-04": closedApril(due) } }, ...extra });
  const stmt = () => screen.getByTestId("overview-statement").textContent.replace(/\s+/g, " ").trim();
  const faturasCard = () => screen.getByTestId("invoices-card");
  const invoiceLine = () => lines().filter((l) => l.includes("Fatura do Principal"));

  it("mês corrente: o aviso entra no início do Atenção, depois do Urgente, sem etiqueta 'hoje'", async () => {
    serve(withInvoice("2026-04-20"));
    await renderDash();
    await waitFor(() => expect(invoiceLine()).toEqual(["AtençãoFatura do Principal vence em 5 dias"]));
    expect(lines()).toEqual([
      "UrgenteDelivery passou R$ 140 do limite",
      "AtençãoFatura do Principal vence em 5 dias",
      "AtençãoLazer em 86% do orçamento",
      "Bom2 pontos em dia: resultado e 2 categorias",
    ]);
    // Alimentação (Atenção) e o ritmo Bom passam das 3 linhas.
    expect(screen.getByTestId("alerts-more")).toHaveTextContent("+2 avisos");
    expect(screen.queryByTestId("alerts-today-label")).toBeNull();
  });

  it("mês passado: o aviso continua, na mesma posição, com a etiqueta 'hoje, 15/04'", async () => {
    localStorage.setItem("fincla.dashboard.period.v1", JSON.stringify({ version: 1, orgs: { "org-alerts": { presetId: "mes_passado", customStart: "2026-03-01", customEnd: "2026-03-31" } } }));
    serve(withInvoice("2026-04-20"));
    await renderDash();
    await waitFor(() => expect(invoiceLine()).toHaveLength(1));
    expect(screen.getByTestId("alerts-today-label")).toHaveTextContent("hoje, 15/04");
    expect(lines()).toEqual([
      "UrgenteDelivery passou R$ 140 do limite",
      "AtençãoFatura do Principal vence em 5 dias",
      "AtençãoLazer em 86% do orçamento",
      "Bom2 pontos em dia: resultado e 2 categorias",
    ]);
  });

  it("fatura aberta não vira aviso", async () => {
    serve({ cards: [PRINCIPAL], invoices: { 7: { month: "2026-04", due_date: "2026-04-20", closing_date: "2026-04-10", status: "open", is_overdue: false, total_amount: { amount: "90.00", currency: "BRL" } } } });
    await renderDash();
    await screen.findByTestId("invoices-card");
    expect(invoiceLine()).toEqual([]);
  });

  it("o bloco de avisos espera as faturas: nunca mostra 'Nada pede atenção hoje' antes delas chegarem", async () => {
    serve({ ...withInvoice("2026-04-20"), alerts: [], highestBudgetUsage: null });
    server.use(http.get("*/v1/credit-cards", async () => { await delay(500); return HttpResponse.json([PRINCIPAL]); }));
    render(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...baseProps} />
      </FinclaPageContext.Provider>,
    );
    await screen.findByTestId("dashboard-main-card");
    await new Promise((r) => setTimeout(r, 150));
    expect(screen.queryByText("Nada pede atenção hoje")).toBeNull();
    expect(screen.queryByTestId("alerts-card")).toBeNull();
    // o esqueleto padrão de carregamento (pacote 1) ocupa o lugar enquanto as faturas não chegam
    expect(screen.getByTestId("alerts-skeleton")).toHaveAttribute("aria-busy", "true");
    await screen.findByTestId("alerts-card");
    expect(screen.queryByText("Nada pede atenção hoje")).toBeNull();
    expect(invoiceLine()).toEqual(["AtençãoFatura do Principal vence em 5 dias"]);
    expect(screen.queryByTestId("alerts-skeleton")).toBeNull();
  });

  it("se as faturas falham, o bloco aparece mesmo assim (só sem o aviso de fatura)", async () => {
    serve({ cards: [PRINCIPAL] });
    server.use(http.get("*/v1/credit-cards", () => HttpResponse.json({ detail: "x" }, { status: 500 })));
    await renderDash();
    expect(lines()[0]).toBe("UrgenteDelivery passou R$ 140 do limite");
    expect(invoiceLine()).toEqual([]);
  });

  it("pagar pelo TOPO atualiza o card e o aviso; desfazer pelo card devolve os três; pagar pelo card tira o topo", async () => {
    serve(withInvoice("2026-04-15", { alerts: [] }));
    await renderDash();
    await waitFor(() => expect(stmt()).toContain("A fatura do Principal (R$ 1.638,25) vence hoje."));
    expect(invoiceLine()).toEqual(["UrgenteFatura do Principal vence hoje"]);
    fireEvent.click(screen.getByTestId("overview-statement-action"));
    await waitFor(() => expect(stmt()).not.toContain("vence hoje"));
    expect(api.calls.markPaid).toEqual([{ cardId: "7", year: "2026", month: "4" }]);
    expect(api.calls.paidDates).toEqual(["2026-04-15"]);
    expect(within(faturasCard()).getByText("Paga")).toBeInTheDocument();
    expect(invoiceLine()).toEqual([]);
    fireEvent.click(within(faturasCard()).getByRole("button", { name: "Desfazer pagamento" }));
    await waitFor(() => expect(stmt()).toContain("A fatura do Principal (R$ 1.638,25) vence hoje."));
    expect(api.calls.unmarkPaid).toEqual([{ cardId: "7", year: "2026", month: "4" }]);
    expect(invoiceLine()).toEqual(["UrgenteFatura do Principal vence hoje"]);
    expect(within(faturasCard()).queryByText("Paga")).toBeNull();
    fireEvent.click(within(faturasCard()).getByRole("button", { name: "Marcar como paga" }));
    await waitFor(() => expect(stmt()).not.toContain("vence hoje"));
    expect(invoiceLine()).toEqual([]);
    expect(api.calls.markPaid).toHaveLength(2);
  });

  it("o detalhe do aviso na gaveta paga e desfaz, e o topo acompanha", async () => {
    serve(withInvoice("2026-04-15", { alerts: [] }));
    await renderDash();
    await waitFor(() => expect(invoiceLine()).toHaveLength(1));
    openCard();
    const drawer = await screen.findByTestId("alerts-drawer");
    fireEvent.click(within(drawer).getAllByTestId("alerts-row").find((r) => r.textContent.includes("Fatura do Principal")));
    fireEvent.click(await within(await screen.findByTestId("alert-detail")).findByRole("button", { name: "Marcar como paga" }));
    await waitFor(() => expect(stmt()).not.toContain("vence hoje"));
    fireEvent.click(await within(screen.getByTestId("alert-detail")).findByRole("button", { name: "Desfazer pagamento" }));
    await waitFor(() => expect(stmt()).toContain("vence hoje"));
  });

  it("a frase do topo acha a fatura que vence HOJE mesmo quando o cartão mostra outra, vencida e mais antiga", async () => {
    serve({
      cards: [PRINCIPAL],
      invoices: { 7: { month: "2026-05", due_date: "2026-05-05", closing_date: "2026-05-10", status: "open", is_overdue: false, total_amount: { amount: "50.00", currency: "BRL" } } },
      closedInvoices: { 7: {
        "2026-03": { month: "2026-03", due_date: "2026-04-05", closing_date: "2026-03-10", status: "closed", is_overdue: true, paid_date: null, total_amount: { amount: "700.00", currency: "BRL" } },
        "2026-04": { month: "2026-04", due_date: "2026-04-15", closing_date: "2026-04-10", status: "closed", is_overdue: false, paid_date: null, total_amount: { amount: "20.00", currency: "BRL" } },
      } },
      alerts: [],
    });
    await renderDash();
    await waitFor(() => expect(stmt()).toContain("A fatura do Principal (R$ 20,00) vence hoje."));
    fireEvent.click(screen.getByTestId("overview-statement-action"));
    await waitFor(() => expect(api.calls.markPaid).toEqual([{ cardId: "7", year: "2026", month: "4" }]));
  });

  it("se pagar pelo topo falha, o erro aparece num lugar só (no topo), não também no card de faturas", async () => {
    serve(withInvoice("2026-04-15", { alerts: [] }));
    server.use(http.patch("*/v1/credit-cards/:id/invoices/:y/:m/mark-paid", () => HttpResponse.json({ detail: "x" }, { status: 500 })));
    await renderDash();
    await waitFor(() => expect(stmt()).toContain("vence hoje"));
    fireEvent.click(screen.getByTestId("overview-statement-action"));
    await screen.findByText(/Não foi possível marcar a fatura como paga/);
    expect(screen.getAllByText(/Não foi possível marcar a fatura como paga/)).toHaveLength(1);
    expect(within(faturasCard()).queryByRole("alert")).toBeNull();
  });
});

describe("célula de faturas na página (#374)", () => {
  it("com a API devolvendo nenhum cartão, a célula existe e o card diz que não há cartão", async () => {
    serve({ cards: [] });
    await renderDash();
    const slot = await screen.findByTestId("invoices-slot");
    expect(within(slot).getByTestId("invoices-no-card")).toHaveTextContent("Você ainda não cadastrou cartão de crédito");
  });

  it("cartões só com fatura vazia no ciclo: a célula existe e o card diz que não há fatura a pagar", async () => {
    serve({ cards: [{ id: 7, description: "Principal", brand: "Visa", last4: "4821", currency: "BRL" }] });
    await renderDash();
    const slot = await screen.findByTestId("invoices-slot");
    expect(within(slot).getByTestId("invoices-none-due")).toHaveTextContent("Nenhuma fatura a pagar agora");
  });

  it("com fatura a mostrar a célula existe e traz o card", async () => {
    serve({ cards: [{ id: 7, description: "Principal", brand: "Visa", last4: "4821", currency: "BRL" }], closedInvoices: { 7: { "2026-04": { month: "2026-04", due_date: "2026-04-20", closing_date: "2026-04-10", status: "closed", total_amount: { amount: "10.00", currency: "BRL" } } } } });
    await renderDash();
    const slot = await screen.findByTestId("invoices-slot");
    expect(within(slot).getByTestId("invoices-card")).toBeInTheDocument();
  });
});
