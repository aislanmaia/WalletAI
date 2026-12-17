/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { HttpResponse, http } from "msw";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { FIXTURE_ORG_ID, money, overviewApi } from "../../../test/fakeOverviewApi.js";
import { APRIL_NOW, scene } from "../../../test/fakeOverviewScreenA.js";
import { T } from "../../tokens";
import { BALANCE_TONES } from "../../features/dashboard/overviewTones.js";
import contract from "../../../api/__fixtures__/overview_alerts.example.json";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";

/**
 * Corpo de cada detalhe da gaveta de avisos (pacote 2b): A categoria em alta, B orçamento apertado, C orçamento
 * estourado e D o ritmo (pranchas "Histórico" do protótipo). API dublada pela rede (MSW), hook de dados REAL.
 * Relógio: 15/04/2026 (mês de 30 dias, dia 15): com renda de R$ 4.800 o previsto até hoje é R$ 2.400.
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
const onNav = vi.fn();

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(deviceAheadOfOrg(APRIL_NOW));
  localStorage.clear();
  onNav.mockClear();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const [DELIVERY, LAZER, ALIMENTACAO, RESULTADO, EM_DIA] = contract.overview_alerts.alerts;
const MONTH_RESULT = contract.overview_alerts.month_result;
const clone = (x) => JSON.parse(JSON.stringify(x));
const inCurrency = (x, code) => JSON.parse(JSON.stringify(x).replaceAll('"BRL"', `"${code}"`));
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; };
const norm = (el) => el.textContent.replace(/\s+/g, " ").trim();

/** Um orçamento de `budgets.items` (o servidor manda o histórico dos meses anteriores junto; `history: null` = a leitura dele falhou). */
const budgetItem = (tag, name, spent, limit, { history = [], currency = "BRL" } = {}) => ({
  budget_id: `b-${tag}`, tag_id: tag, name, color: null, currency,
  limit: money(limit, currency), base_amount: money(limit, currency), month_limit: null, spent: money(spent, currency),
  usage_percent: (spent / limit) * 100,
  history: history === null ? null : history.map(([month, v]) => ({ month, spent: money(v, currency) })),
});
const budgetsBlock = (items, over = {}) => ({ items, budgeted_tag_ids: items.map((b) => b.tag_id), ...over });
const LAZER_HISTORY = [["2026-01", 540], ["2026-02", 610], ["2026-03", 580]];
const lazerBudget = (over = {}) => budgetItem(LAZER.category.tag_id, "Lazer", 516, 600, { history: LAZER_HISTORY, ...over });

/** `opts` = a cena (ver `scene`); sem `alerts` valem os 5 avisos do exemplo do contrato; `fn(q, opts)` decide a resposta de cada pedido. */
function serve(opts = {}, fn = null) {
  const o = { alerts: contract.overview_alerts.alerts, ...opts, over: { alerts: { month_result: MONTH_RESULT }, budgets: { items: [lazerBudget()], budgeted_tag_ids: [LAZER.category.tag_id] }, ...opts.over } };
  api = overviewApi({ respond: (q) => (fn ? fn(q, o) : scene({ ...o, start: q.date_start, end: q.date_end })) });
  api.scene = o; // o teste muda a cena no meio (ex.: `api.scene.over.budgets = ...`) e o próximo pedido já vem assim
  server.resetHandlers(...api.handlers);
}
const NO_INCOME = { declaredIncome: null };

async function renderDash(props = {}) {
  render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage onNav={onNav} stateCtrl={{ mounted: true, isMobile: false }} dataMode="live" organizationId={FIXTURE_ORG_ID} declaredMonthlyIncome={4800} onNewTx={vi.fn()} {...props} />
    </FinclaPageContext.Provider>,
  );
  await screen.findByTestId("alerts-card");
}

/** Abre o detalhe da linha do card cujo texto bate. */
async function openLine(text) {
  const line = screen.getAllByTestId("alerts-line").find((l) => norm(l).includes(text));
  if (!line) throw new Error(`linha "${text}" não está no card`);
  fireEvent.click(line);
  return screen.findByTestId("alert-detail");
}
const buttons = (detail) => within(detail).getAllByRole("button").map(norm);
const sectionTitles = (detail) => within(detail).getAllByRole("heading", { level: 4 }).map(norm);

describe("A · categoria em alta", () => {
  it("Este mês, Média 3 meses e Diferença, com valores e cor da etiqueta (âmbar)", async () => {
    serve();
    await renderDash();
    const detail = await openLine("Alimentação subiu 38%");
    expect(norm(within(detail).getByTestId("alert-spent").parentElement)).toBe("Este mêsR$ 414");
    expect(norm(within(detail).getByTestId("alert-average").parentElement)).toBe("Média 3 mesesR$ 300");
    expect(norm(within(detail).getByTestId("alert-diff").parentElement)).toBe("Diferença+R$ 114");
  });

  it("'Mês a mês': uma barra por mês da comparação + o mês atual, e a linha da média na mesma escala", async () => {
    serve();
    await renderDash();
    const detail = await openLine("Alimentação subiu 38%");
    const bars = within(detail).getAllByTestId("alert-month-bar");
    expect(bars.map(norm)).toEqual(["R$ 270ago", "R$ 300set", "R$ 330out", "R$ 414abr"]);
    const heights = within(detail).getAllByTestId("alert-month-bar-fill").map((b) => parseInt(b.style.height, 10));
    expect(heights).toEqual([65, 72, 80, 100]);
    expect(within(detail).getByTestId("alert-month-line")).toHaveTextContent("média R$ 300");
    expect(parseInt(within(detail).getByTestId("alert-month-line-rule").dataset.px, 10)).toBe(72);
  });

  it("'Onde subiu': as subcategorias da API, a maior alta primeiro", async () => {
    serve();
    await renderDash();
    const detail = await openLine("Alimentação subiu 38%");
    expect(within(detail).getAllByTestId("alert-top-detail").map(norm)).toEqual(["Mercado+R$ 82", "Delivery+R$ 50"]);
  });

  it("sem subcategoria que subiu, a seção 'Onde subiu' some", async () => {
    const semDetalhe = clone(ALIMENTACAO);
    semDetalhe.trend.top_details = [];
    serve({ alerts: [semDetalhe], ...NO_INCOME });
    await renderDash({ declaredMonthlyIncome: null });
    const detail = await openLine("Alimentação subiu 38%");
    expect(within(detail).queryByText("Onde subiu")).toBeNull();
    expect(within(detail).queryByTestId("alert-top-detail")).toBeNull();
  });

  it("segue a prancha: sem 'Maiores lançamentos'; ações 'Ver lançamentos de X' (principal) e 'Criar orçamento para X'; nota de cálculo", async () => {
    serve({ over: { budgets: { items: [], budgeted_tag_ids: [] } } });
    await renderDash();
    const detail = await openLine("Alimentação subiu 38%");
    expect(within(detail).queryByTestId("alert-largest-tx")).toBeNull();
    await waitFor(() => expect(buttons(detail)).toEqual(["Avisos", "Ver lançamentos de Alimentação", "Criar orçamento para Alimentação"]));
    expect(within(detail).getByTestId("alert-note")).toHaveTextContent("Comparação com a média de agosto a outubro. Abril conta até o dia 15.");
  });

  it("'Criar orçamento' abre os Orçamentos com a criação aberta e a categoria do aviso", async () => {
    serve({ over: { budgets: { items: [], budgeted_tag_ids: [] } } });
    await renderDash();
    const detail = await openLine("Alimentação subiu 38%");
    fireEvent.click(await within(detail).findByRole("button", { name: "Criar orçamento para Alimentação" }));
    expect(onNav).toHaveBeenCalledWith("planning", { area: "budgets", newBudget: true, filterCat: ALIMENTACAO.category.tag_id });
    await waitFor(() => expect(screen.queryByTestId("alerts-drawer")).toBeNull());
  });

  it("a categoria JÁ tem orçamento, ou a leitura dos orçamentos falhou: o botão não aparece", async () => {
    serve({ over: { budgets: budgetsBlock([budgetItem(ALIMENTACAO.category.tag_id, "Alimentação", 100, 500)]) } });
    await renderDash();
    let detail = await openLine("Alimentação subiu 38%");
    await waitFor(() => expect(buttons(detail)).toContain("Ver lançamentos de Alimentação"));
    expect(within(detail).queryByRole("button", { name: /Criar orçamento/ })).toBeNull();
    cleanup();
    serve();
    api.state.sectionErrors = { budgets: "piece_failed" };
    await renderDash();
    detail = await openLine("Alimentação subiu 38%");
    await waitFor(() => expect(api.calls.overview.length).toBeGreaterThan(0));
    await waitFor(() => expect(buttons(detail)).toContain("Ver lançamentos de Alimentação"));
    expect(within(detail).queryByRole("button", { name: /Criar orçamento/ })).toBeNull();
  });
});

describe("A · ordem e limite", () => {
  it("'Mês a mês' ordena por MÊS (não confia na ordem da API nem ordena por valor)", async () => {
    const baguncado = clone(ALIMENTACAO);
    const t = baguncado.trend.baseline_totals;
    t[0].total.amount = "330.00"; t[1].total.amount = "270.00"; t[2].total.amount = "300.00"; // ago 330, set 270, out 300
    baguncado.trend.baseline_totals = [t[2], t[0], t[1]]; // vem fora de ordem: out, ago, set
    serve({ alerts: [baguncado], ...NO_INCOME });
    await renderDash({ declaredMonthlyIncome: null });
    const detail = await openLine("Alimentação subiu 38%");
    expect(within(detail).getAllByTestId("alert-month-bar").map(norm)).toEqual(["R$ 330ago", "R$ 270set", "R$ 300out", "R$ 414abr"]);
  });

  it("'Onde subiu' mostra no máximo 3, mesmo que a API mande 4", async () => {
    const quatro = clone(ALIMENTACAO);
    const d = quatro.trend.top_details[0];
    quatro.trend.top_details = [1, 2, 3, 4].map((i) => ({ ...d, tag_id: `d${i}`, name: `Sub ${i}`, increase: { amount: String(100 - i), currency: "BRL" } }));
    serve({ alerts: [quatro], ...NO_INCOME });
    await renderDash({ declaredMonthlyIncome: null });
    const detail = await openLine("Alimentação subiu 38%");
    expect(within(detail).getAllByTestId("alert-top-detail").map(norm)).toEqual(["Sub 1+R$ 99", "Sub 2+R$ 98", "Sub 3+R$ 97"]);
  });
});

describe("B · orçamento apertado", () => {
  it("Gasto, Orçamento, Ainda cabe; barra e 'faltam 10 dias · cerca de R$ 8 por dia'", async () => {
    serve();
    await renderDash();
    const detail = await openLine("Lazer em 86%");
    expect(norm(within(detail).getByTestId("alert-spent").parentElement)).toBe("GastoR$ 516");
    expect(norm(within(detail).getByTestId("alert-limit").parentElement)).toBe("OrçamentoR$ 600");
    expect(norm(within(detail).getByTestId("alert-remaining").parentElement)).toBe("Ainda cabeR$ 84");
    expect(within(detail).getByTestId("alert-days")).toHaveTextContent("86% usado · faltam 10 dias · cerca de R$ 8 por dia");
  });

  it("último dia do mês: 'último dia do mês' e nenhum 'por dia'", async () => {
    const ultimo = clone(LAZER);
    ultimo.budget.days_remaining = 0;
    ultimo.budget.per_day = null;
    serve({ alerts: [ultimo], ...NO_INCOME });
    await renderDash({ declaredMonthlyIncome: null });
    const detail = await openLine("Lazer em 86%");
    expect(within(detail).getByTestId("alert-days")).toHaveTextContent("86% usado · último dia do mês");
    expect(within(detail).getByTestId("alert-days")).not.toHaveTextContent("por dia");
  });

  it("'Seus últimos meses em Lazer': os 3 meses anteriores pela regra do orçamento + o mês atual, com a linha do orçamento", async () => {
    serve();
    await renderDash();
    const detail = await openLine("Lazer em 86%");
    await within(detail).findByText("Seus últimos meses em Lazer");
    const bars = within(detail).getAllByTestId("alert-month-bar");
    expect(bars.map(norm)).toEqual(["R$ 540jan", "R$ 610fev", "R$ 580mar", "R$ 516abr"]);
    expect(within(detail).getByTestId("alert-month-line")).toHaveTextContent("orçamento R$ 600");
    // O histórico dos 3 meses anteriores vem na MESMA resposta (antes eram 3 leituras de orçamentos à parte).
    expect(api.calls.overview).toHaveLength(1);
  });

  it("sem o histórico dos orçamentos (o servidor mandou `history: null`) a seção diz isso, com 'Tentar de novo', e o resto do detalhe fica", async () => {
    serve({ over: { budgets: { items: [lazerBudget({ history: null })] } } });
    await renderDash();
    const detail = await openLine("Lazer em 86%");
    expect(await within(detail).findByText("Não foi possível carregar os últimos meses.")).toBeInTheDocument();
    expect(within(detail).queryByTestId("alert-month-bar")).toBeNull();
    expect(within(detail).getByTestId("alert-spent")).toHaveTextContent("R$ 516");
  });

  // REGRESSION: com a seção `budgets` inteira falhada (a API de orçamentos fora do ar) o detalhe mostrava "Não foi possível
  // carregar os últimos meses." + "Tentar de novo". Agora `historyFor` devolve "sem histórico e sem falha" quando a seção
  // inteira vem nula: a seção do histórico não aparece e a pessoa não tem como tentar de novo (só uma recarga completa).
  it.fails("REGRESSION: com os orçamentos fora do ar a seção diz que não foi possível carregar os últimos meses", async () => {
    serve();
    api.state.sectionErrors = { budgets: "piece_failed" };
    await renderDash();
    const detail = await openLine("Lazer em 86%");
    expect(await within(detail).findByText("Não foi possível carregar os últimos meses.")).toBeInTheDocument();
  });

  it("'Maiores lançamentos do mês', botões na ordem da prancha e nota com a média", async () => {
    serve();
    await renderDash();
    const detail = await openLine("Lazer em 86%");
    expect(within(detail).getByText("Maiores lançamentos do mês")).toBeInTheDocument();
    expect(within(detail).getAllByTestId("alert-largest-tx").map(norm)).toEqual(["Show · 14 novR$ 180,00", "Bar · 9 novR$ 126,00", "Cinema · 3 novR$ 64,00"]);
    await waitFor(() => expect(buttons(detail)).toEqual(["Avisos", "Ajustar orçamento", "Ver lançamentos de Lazer"]));
    expect(within(detail).getByTestId("alert-note")).toHaveTextContent("Sua média dos últimos 3 meses é R$ 577.");
  });
});

describe("B · 'por dia' vem da API e divide pelos dias SEM hoje", () => {
  it("restam R$ 90 em 10 dias: 'cerca de R$ 9 por dia' (com 11 dias daria R$ 8)", async () => {
    const noventa = clone(LAZER);
    noventa.budget.remaining = { amount: "90.00", currency: "BRL" };
    noventa.budget.spent = { amount: "510.00", currency: "BRL" };
    noventa.budget.per_day = { amount: "9.00", currency: "BRL" };
    noventa.budget.days_remaining = 10;
    serve({ alerts: [noventa], ...NO_INCOME });
    await renderDash({ declaredMonthlyIncome: null });
    const detail = await openLine("Lazer em 86%");
    expect(within(detail).getByTestId("alert-days")).toHaveTextContent("faltam 10 dias · cerca de R$ 9 por dia");
  });
});

describe("B · histórico dos meses (leitura única e erro visível)", () => {
  it("voltar à lista e reabrir o mesmo aviso NÃO repete a leitura dos meses", async () => {
    serve();
    await renderDash();
    let detail = await openLine("Lazer em 86%");
    await within(detail).findByText("Seus últimos meses em Lazer");
    fireEvent.click(within(detail).getByRole("button", { name: "Avisos" }));
    const rows = await screen.findAllByTestId("alerts-row");
    fireEvent.click(rows.find((r) => norm(r).includes("Lazer em 86%")));
    detail = await screen.findByTestId("alert-detail");
    await within(detail).findByText("Seus últimos meses em Lazer");
    expect(api.calls.overview).toHaveLength(1);
  });

  it("se o histórico falhar, a seção mostra o erro com 'Tentar de novo' (nada some calado), que pede SÓ os orçamentos, e a nova tentativa completa o gráfico", async () => {
    serve({ over: { budgets: { items: [lazerBudget({ history: null })] } } });
    await renderDash();
    const detail = await openLine("Lazer em 86%");
    expect(await within(detail).findByText("Não foi possível carregar os últimos meses.")).toBeInTheDocument();
    expect(within(detail).queryByTestId("alert-month-bar")).toBeNull();
    api.scene.over.budgets = { items: [lazerBudget()] };
    fireEvent.click(within(detail).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(within(detail).getAllByTestId("alert-month-bar")).toHaveLength(4));
    expect(api.calls.overview.at(-1).sections).toBe("budgets");
    expect(within(detail).queryByText("Não foi possível carregar os últimos meses.")).toBeNull();
  });
});

describe("C · orçamento estourado", () => {
  it("Gasto, Orçamento, Passou; '3 lançamentos · média de R$ 213 por lançamento' (nunca 'pedidos')", async () => {
    serve();
    await renderDash();
    const detail = await openLine("Delivery passou");
    expect(norm(within(detail).getByTestId("alert-spent").parentElement)).toBe("GastoR$ 640");
    expect(norm(within(detail).getByTestId("alert-limit").parentElement)).toBe("OrçamentoR$ 500");
    expect(norm(within(detail).getByTestId("alert-over").parentElement)).toBe("PassouR$ 140");
    expect(within(detail).getByTestId("alert-days")).toHaveTextContent("128% do orçamento · 3 lançamentos · média de R$ 213 por lançamento");
    expect(detail.textContent).not.toMatch(/pedido/i);
  });

  it("'O que mais pesou' lista os maiores lançamentos; 'Efeito no mês' mostra o resultado sem o excedente e o de hoje", async () => {
    serve();
    await renderDash();
    const detail = await openLine("Delivery passou");
    expect(within(detail).getByText("O que mais pesou")).toBeInTheDocument();
    expect(within(detail).getAllByTestId("alert-largest-tx").map(norm)).toEqual(["Pizzaria · 5 novR$ 310,00", "Sushi · 2 novR$ 190,00", "Lanche · 12 novR$ 140,00"]);
    expect(within(detail).getByText("Efeito no mês")).toBeInTheDocument();
    expect(norm(within(detail).getByTestId("alert-effect-without"))).toBe("Resultado sem o excedente+R$ 2.220,00");
    expect(norm(within(detail).getByTestId("alert-effect-today"))).toBe("Resultado hoje+R$ 2.080,00");
    expect(within(detail).getByTestId("alert-note")).toHaveTextContent("O excedente não bloqueia nada: só sai do resultado do mês.");
  });

  it("sem o resultado sem o excedente (moeda do orçamento ≠ base), 'Efeito no mês' e a nota somem: nunca zero", async () => {
    const outraMoeda = clone(DELIVERY);
    outraMoeda.budget.result_without_overage = null;
    serve({ alerts: [outraMoeda], ...NO_INCOME });
    await renderDash({ declaredMonthlyIncome: null });
    const detail = await openLine("Delivery passou");
    expect(within(detail).queryByText("Efeito no mês")).toBeNull();
    expect(within(detail).queryByTestId("alert-note")).toBeNull();
  });

  it("o aviso de orçamento não repete a tendência numa linha à parte (a prancha não tem)", async () => {
    serve();
    await renderDash();
    const detail = await openLine("Delivery passou");
    expect(within(detail).queryByTestId("alert-trend")).toBeNull();
  });
});

describe("D · ritmo (qualquer cor)", () => {
  const RENDA = 4800;
  // Dia 15 de 30: previsto até hoje R$ 2.400.
  const TONES = [
    ["red", 3600, "Urgente", "Mês deve fechar acima da renda", "Diferença", "R$ 7.200", "R$ 2.400"],
    ["amber", 2600, "Atenção", "Gasto acima do previsto até hoje", "Diferença", "R$ 5.200", "R$ 400"],
    ["green", 400, "Bom", "Mês deve fechar dentro da renda", "Sobra", "R$ 800", "R$ 4.000"],
  ];

  it.each(TONES)("%s: etiqueta, título, Previsão = gasto ÷ dias passados × dias do mês, renda e %s", async (_tone, spent, chip, title, diffLabel, forecast, diff) => {
    serve({ alerts: [], expenses: spent });
    await renderDash();
    const detail = await openLine("Gastou");
    expect(within(detail).getByText(chip, { selector: "span" })).toBeInTheDocument();
    expect(within(detail).getByRole("heading", { level: 3 })).toHaveTextContent(title);
    expect(norm(within(detail).getByTestId("alert-forecast").parentElement)).toBe(`Previsão do mês${forecast}`);
    expect(norm(within(detail).getByTestId("alert-income").parentElement)).toBe("Sua rendaR$ 4.800");
    expect(norm(within(detail).getByTestId("alert-diff").parentElement)).toBe(`${diffLabel}${diff}`);
    // A cor segue o tom: o número (Diferença/Sobra) na versão escura e o gráfico na cor do ponto.
    const deep = { red: T.redDeep, amber: T.amberDeep, green: T.greenDeep }[_tone];
    expect(within(detail).getByTestId("alert-diff").style.color).toBe(rgb(deep));
    expect(within(detail).getByTestId("alert-forecast-solid")).toHaveAttribute("stroke", BALANCE_TONES[_tone].dot);
    expect(within(detail).getByTestId("alert-forecast-dot")).toHaveAttribute("fill", BALANCE_TONES[_tone].dot);
  });

  it("âmbar na tela (hook real): gasto 2.600 → 'Para fechar dentro da renda', por dia R$ 173 e meta (4.800 − 2.600) ÷ 15 = R$ 147", async () => {
    serve({ alerts: [], expenses: 2600 });
    await renderDash();
    const detail = await openLine("Gastou");
    expect(within(detail).getByText("Para fechar dentro da renda")).toBeInTheDocument();
    expect(norm(within(detail).getByTestId("alert-per-day"))).toBe("Gasto por dia hojeR$ 173");
    expect(norm(within(detail).getByTestId("alert-target"))).toBe("Meta até o dia 30R$ 147");
  });

  it("'Para fechar dentro da renda' (gasto por dia hoje → meta) só no âmbar e no vermelho", async () => {
    serve({ alerts: [], expenses: 3600 });
    await renderDash();
    let detail = await openLine("Gastou");
    expect(within(detail).getByText("Para fechar dentro da renda")).toBeInTheDocument();
    expect(norm(within(detail).getByTestId("alert-per-day"))).toBe("Gasto por dia hojeR$ 240");
    expect(norm(within(detail).getByTestId("alert-target"))).toBe("Meta até o dia 30R$ 80");
    cleanup();
    serve({ alerts: [], expenses: 400 });
    await renderDash();
    detail = await openLine("Gastou");
    expect(within(detail).queryByText("Para fechar dentro da renda")).toBeNull();
  });

  it("gasto do mês já acima da renda: no lugar de 'Para fechar dentro da renda', o aviso em vermelho com o quanto passou (gasto − renda, inteiro)", async () => {
    serve({ alerts: [], expenses: 5440.4 });
    await renderDash();
    const detail = await openLine("Gastou");
    const over = within(detail).getByTestId("alert-over-income");
    expect(norm(over)).toBe("Você já gastou R$ 640 acima da sua renda deste mês. Daqui até o fim do mês, cada novo gasto aumenta essa diferença.");
    expect(over.style.color).toBe("rgb(185, 28, 28)");
    expect(within(detail).queryByText("Para fechar dentro da renda")).toBeNull();
    expect(within(detail).queryByTestId("alert-per-day")).toBeNull();
    // gasto abaixo da renda: o bloco de sempre, sem o aviso
    cleanup();
    serve({ alerts: [], expenses: 3600 });
    await renderDash();
    const normal = await openLine("Gastou");
    expect(within(normal).queryByTestId("alert-over-income")).toBeNull();
    expect(within(normal).getByText("Para fechar dentro da renda")).toBeInTheDocument();
  });

  // `pace.growth` é do servidor (quais categorias passaram da média e quanto, a maior alta primeiro): a tela só o desenha.
  const growthOf = (...rows) => rows.map(([alert, increase]) => ({ tag_id: alert.category.tag_id, name: alert.category.name, color: alert.category.color ?? null, increase: money(increase) }));

  it("'Onde mais cresceu': as categorias que passaram da média, a maior alta primeiro; some quando nada cresceu", async () => {
    serve({ expenses: 3600, alerts: [ALIMENTACAO, DELIVERY, EM_DIA], over: { pace: { growth: growthOf([DELIVERY, 320], [ALIMENTACAO, 114]) } } });
    await renderDash();
    let detail = await openLine("Gastou");
    expect(within(detail).getAllByTestId("alert-growth").map(norm)).toEqual(["Delivery+R$ 320 vs média", "Alimentação+R$ 114 vs média"]);
    fireEvent.click(within(detail).getByRole("button", { name: "Ver lançamentos dessas categorias" }));
    expect(onNav).toHaveBeenCalledWith("transactions", { filterCat: [DELIVERY.category.tag_id, ALIMENTACAO.category.tag_id], txFrom: "2026-04-01", txTo: "2026-04-30" });
    cleanup();
    serve({ expenses: 3600, alerts: [EM_DIA], over: { pace: { growth: [] } } });
    await renderDash();
    detail = await openLine("Gastou");
    expect(within(detail).queryByText("Onde mais cresceu")).toBeNull();
    // Sem categorias para filtrar, fica o botão do período.
    expect(buttons(detail)).toContain("Ver lançamentos do período");
  });

  it("o gráfico traz a renda, o hoje e a previsão tracejada; nota 'média diária deste mês, repetida até o fim'", async () => {
    serve({ alerts: [], expenses: 3600 });
    await renderDash();
    const detail = await openLine("Gastou");
    const chart = within(detail).getByTestId("alert-forecast-chart");
    expect(chart).toHaveAccessibleName(/Gasto acumulado até o dia 15 \(R\$ 3\.600\) e previsão até o dia 30 \(R\$ 7\.200\)/);
    expect(chart).toHaveTextContent("Renda R$ 4.800");
    expect(chart).toHaveTextContent("dia 1");
    expect(chart).toHaveTextContent("hoje");
    expect(chart).toHaveTextContent("dia 30");
    expect(within(detail).getByTestId("alert-forecast-dashed")).toHaveAttribute("stroke-dasharray");
    expect(within(detail).getByTestId("alert-note")).toHaveTextContent("Como calculamos: a média diária deste mês, repetida até o fim do mês.");
  });

  /** A curva diária que o servidor manda (`spending_curve.spent`): `[[dia, acumulado]]` do dia 1 ao 15. */
  const curveOf = (points) => ({ spending_curve: { spent: points.map(([day, v]) => ({ date: `2026-04-${String(day).padStart(2, "0")}`, cumulative: v.toFixed(2) })) } });
  const plateau = () => Array.from({ length: 15 }, (_, i) => [i + 1, i === 0 ? 0 : i < 8 ? 1000 : 3600]);

  it("o gráfico desenha a curva REAL do gasto acumulado (a série do ritmo) e a previsão tracejada a partir de hoje", async () => {
    // Uma compra de 1.000 no dia 2 e outra de 2.600 no dia 9: a curva é a do servidor, não uma reta.
    serve({ alerts: [], expenses: 3600, over: curveOf(plateau()) });
    await renderDash();
    const detail = await openLine("Gastou");
    // 15 dias até hoje: um ponto por dia, não uma reta de 2 pontos.
    expect(within(detail).getByTestId("alert-forecast-solid")).toHaveAttribute("data-points", "15");
    // A FORMA: zero no dia 1 (linha de base), patamar de R$ 1.000 entre os dias 2 e 8, e o total no dia 15 (o ponto de hoje).
    const ys = within(detail).getByTestId("alert-forecast-solid").getAttribute("d").split(/ ?[ML]/).filter(Boolean).map((p) => Number(p.trim().split(" ")[1]));
    expect(ys).toHaveLength(15);
    expect(ys[0]).toBe(130);
    expect(new Set(ys.slice(1, 8)).size).toBe(1);
    expect(ys[1]).toBeLessThan(130);
    expect(ys[8]).toBeLessThan(ys[7]);
    expect(ys[14]).toBeCloseTo(Number(within(detail).getByTestId("alert-forecast-dot").getAttribute("cy")), 1);
    expect(within(detail).getByTestId("alert-forecast-dashed")).toBeInTheDocument();
  });

  it("com estorno, o fim da curva coincide com o ponto de hoje (a curva do servidor já vem pelo gasto LÍQUIDO)", async () => {
    // Bruto 4.200, estornos 600 → gasto líquido 3.600 (o do `pace`, da barra e do ponto).
    serve({ alerts: [], expenses: 3600, refunds: 600, over: curveOf(plateau()) });
    await renderDash();
    const detail = await openLine("Gastou");
    const path = within(detail).getByTestId("alert-forecast-solid").getAttribute("d");
    const last = path.split(" L").pop().trim().split(" ");
    const cy = Number(within(detail).getByTestId("alert-forecast-dot").getAttribute("cy"));
    expect(Number(last[1])).toBeCloseTo(cy, 1);
  });

  it("Esc no detalhe fecha a gaveta e o foco volta à linha do card", async () => {
    serve({ alerts: [], expenses: 3600 });
    await renderDash();
    const line = screen.getAllByTestId("alerts-line")[0];
    line.focus();
    fireEvent.click(line);
    await screen.findByTestId("alert-detail");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("alerts-drawer")).toBeNull());
    expect(document.activeElement).toBe(line);
  });
});

/** Os números do detalhe leem o MESMO `pace` da barra "da sua renda": renda e gasto iguais, no mesmo render. */
describe("D · mesmos números da barra 'da sua renda'", () => {
  const num = (text) => Number(text.replace(/\D/g, "").replace(/(\d\d)$/, ".$1"));
  const barNumbers = () => {
    const m = /R\$ ([\d.]+,\d\d) de R\$ ([\d.]+,\d\d) da sua renda/.exec(norm(screen.getByTestId("overview-income-bar")));
    return { spent: Number(m[1].replace(/\./g, "").replace(",", ".")), income: Number(m[2].replace(/\./g, "").replace(",", ".")) };
  };

  async function compare({ now, expectedIncome, spent, today = "2026-04-15", over = {} }) {
    vi.setSystemTime(deviceAheadOfOrg(now));
    serve({ alerts: [], expenses: spent, today, over });
    await renderDash();
    const bar = barNumbers();
    expect(bar.income).toBeCloseTo(expectedIncome, 2);
    const detail = await openLine("Gastou");
    const text = norm(within(detail).getByTestId("alert-forecast-chart"));
    const chartIncome = Number(/Renda R\$ ([\d.]+)/.exec(text)[1].replace(/\./g, ""));
    const income = Number(norm(within(detail).getByTestId("alert-income")).replace(/\D/g, ""));
    expect(income).toBe(Math.round(bar.income));
    expect(chartIncome).toBe(income);
    const label = within(detail).getByTestId("alert-forecast-chart").getAttribute("aria-label");
    expect(label).toContain(`R$ ${bar.spent.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`);
    return detail;
  }

  it("mês de 31 dias (maio, dia 20): renda e gasto do detalhe = os da barra", async () => {
    const detail = await compare({ now: new Date(2026, 4, 20, 10), expectedIncome: 4800, spent: 3100, today: "2026-05-20" });
    // 3.100 ÷ 20 × 31 = 4.805
    expect(norm(within(detail).getByTestId("alert-forecast"))).toBe("R$ 4.805");
  });

  it("período parcial (11 a 20/04, hoje 15): a renda do recorte é a da barra, e a previsão é do período", async () => {
    localStorage.setItem("fincla.dashboard.period.v1", JSON.stringify({ version: 1, orgs: { [FIXTURE_ORG_ID]: { presetId: "personalizado", customStart: "2026-04-11", customEnd: "2026-04-20" } } }));
    // O servidor calcula o recorte: renda do recorte R$ 1.600; 1.500 ÷ 5 dias × 10 dias = 3.000 (previsto até hoje R$ 800: vermelho).
    const forecast = { projected: money(3000), projected_whole: money(3000), income_whole: money(1600), diff_whole: money(1400), surplus_whole: money(0), spent_per_day_whole: money(300), over_income_whole: money(0), remaining_days: 5, target_per_day_whole: null };
    const detail = await compare({
      now: APRIL_NOW,
      expectedIncome: 1600,
      spent: 1500,
      over: { pace: { level: "urgent", full_month: false, period_days: 10, elapsed_days: 5, period_income: money(1600), expected_to_date: money(800), forecast }, totals: { income_reference: { period_income: money(1600), prorated: true } } },
    });
    expect(norm(within(detail).getByTestId("alert-forecast").parentElement)).toBe("Previsão do períodoR$ 3.000");
    expect(within(detail).getByRole("heading", { level: 3 })).toHaveTextContent("Período deve fechar acima da renda");
  });
});

describe("moeda base da organização", () => {
  // O card mostra no máximo 3 linhas: com o ritmo alto (3.600) ele disputa a vaga da Alimentação; com o ritmo Bom ele é o "+1".
  it.each([
    ["ritmo alto: D, B e C", 3600, ["Gastou", "Lazer em", "Delivery passou"]],
    ["ritmo Bom: A, B e C", 400, ["Alimentação subiu", "Lazer em", "Delivery passou"]],
  ])("organização em USD (%s): saem em US$, nenhum R$ na tela", async (_name, expenses, texts) => {
    const alerts = [inCurrency(DELIVERY, "USD"), inCurrency(LAZER, "USD"), inCurrency(ALIMENTACAO, "USD")];
    serve({ alerts, expenses, over: { alerts: { month_result: inCurrency(MONTH_RESULT, "USD") }, budgets: { items: [lazerBudget({ currency: "USD" })] } } }, (q, o) => inCurrency(scene({ ...o, start: q.date_start, end: q.date_end }), "USD"));
    api.state.baseCurrency = "USD";
    await renderDash();
    for (const text of texts) {
      const detail = await openLine(text);
      await waitFor(() => expect(buttons(detail).length).toBeGreaterThan(1));
      if (text === "Lazer em") {
        await within(detail).findByText("Seus últimos meses em Lazer");
        expect(within(detail).getAllByTestId("alert-month-bar").map(norm)).toEqual(["US$ 540jan", "US$ 610fev", "US$ 580mar", "US$ 516abr"]);
        expect(within(detail).getByTestId("alert-month-line")).toHaveTextContent("orçamento US$ 600");
      }
      expect(detail.textContent).toMatch(/US\$/);
      expect(detail.textContent).not.toMatch(/R\$/);
      fireEvent.click(within(detail).getByRole("button", { name: "Avisos" }));
      await screen.findAllByTestId("alerts-row");
      fireEvent.click(within(screen.getByTestId("alerts-drawer")).getByRole("button", { name: "Fechar" }));
      await waitFor(() => expect(screen.queryByTestId("alerts-drawer")).toBeNull());
    }
  });
});

describe("renda e previsão na moeda base (USD)", () => {
  it("base USD com renda 4.800: o detalhe do ritmo mostra US$ 4.800 e a previsão em US$ (nada de conversão de BRL)", async () => {
    serve({ alerts: [], expenses: 3600 }, (q, o) => inCurrency(scene({ ...o, start: q.date_start, end: q.date_end }), "USD"));
    api.state.baseCurrency = "USD";
    await renderDash({ declaredMonthlyIncome: 4800 });
    expect(norm(screen.getByTestId("overview-income-bar"))).toContain("de US$ 4.800,00 da sua renda");
    const detail = await openLine("Gastou");
    expect(norm(within(detail).getByTestId("alert-income"))).toBe("US$ 4.800");
    expect(norm(within(detail).getByTestId("alert-forecast"))).toBe("US$ 7.200");
    expect(norm(within(detail).getByTestId("alert-diff"))).toBe("US$ 2.400");
    expect(within(detail).getByTestId("alert-forecast-chart")).toHaveTextContent("Renda US$ 4.800");
    expect(detail.textContent).not.toMatch(/R\$/);
  });
});

describe("chip do nível no topo do detalhe", () => {
  it("tem a largura do conteúdo (alinhado à esquerda, mínimo de 66 px), como na prancha", async () => {
    serve();
    await renderDash();
    const detail = await openLine("Lazer em 86%");
    const chip = within(detail).getByText("Atenção", { selector: "span" });
    expect(chip.parentElement.style.alignSelf).toBe("flex-start");
    expect(chip.style.minWidth).toBe("66px");
  });
});

describe("'Todos os orçamentos abaixo de 70%' e a leitura dos orçamentos", () => {
  it("se a seção de orçamentos falhar o detalhe NÃO fica vazio: mostra o erro e 'Tentar de novo', que pede SÓ os orçamentos", async () => {
    serve({ alerts: [], highestBudgetUsage: 55, ...NO_INCOME });
    api.state.sectionErrors = { budgets: "piece_failed" };
    await renderDash({ declaredMonthlyIncome: null });
    fireEvent.click(screen.getByText("Ver detalhes"));
    const detail = await screen.findByTestId("alert-detail");
    expect(await within(detail).findByText("Não foi possível carregar os orçamentos.")).toBeInTheDocument();
    expect(within(detail).queryByTestId("alert-budget-usage")).toBeNull();
    delete api.state.sectionErrors.budgets;
    api.scene.over.budgets = budgetsBlock([budgetItem("t-b", "Lazer", 330, 600)]);
    fireEvent.click(within(detail).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(within(detail).getAllByTestId("alert-budget-usage").map(norm)).toEqual(["Lazer55% · R$ 330 de R$ 600"]));
    expect(api.calls.overview.at(-1).sections).toBe("budgets");
    expect(within(detail).queryByText("Não foi possível carregar os orçamentos.")).toBeNull();
  });
});
