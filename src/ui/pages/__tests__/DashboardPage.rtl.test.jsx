/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { categoryRow, money } from "../../../test/fakeOverviewApi.js";
import { APRIL_TODAY as FAKE_TODAY, periodApi } from "../../../test/fakeOverviewScreenB.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";

/**
 * A API é dublada pela rede (MSW) — o hook de dados e a página são os de verdade.
 * Os valores que a tela DERIVA (ritmo, categorias, débitos, moeda base) saem do código
 * de produção a partir do corpo das respostas, como nos testes do hub de cartões.
 * O relógio (só `Date`) fica em 15/04/2026 para o período padrão não depender de quando
 * a suíte roda.
 */
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }) => <div data-testid="recharts-rc">{children}</div>,
  CartesianGrid: () => null,
  ComposedChart: ({ children, data }) => (
    <div data-testid="composed-chart" data-points={JSON.stringify(data ?? [])}>{children}</div>
  ),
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
  serve();
});

afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

/** Sobe a API do `/v1/overview` com o baseline do arquivo (organização vazia) + o que o teste muda. Cada teste parte do mesmo estado. */
function serve(options = {}) {
  api = periodApi(options);
  server.resetHandlers(...api.handlers);
  return api;
}

const baseProps = {
  onNav: vi.fn(),
  stateCtrl: { mounted: true, isMobile: false },
  dataMode: "live",
  organizationId: "org-rtl",
  onNewTx: vi.fn(),
};

/** Espera as respostas do período chegarem (o card deixa de mostrar "—" em Entrou). */
async function loaded() {
  await waitFor(() => {
    const entrou = screen.queryByTestId("overview-entrou");
    expect(entrou).toBeTruthy();
    expect(entrou.textContent).not.toBe("—");
  });
}

async function renderDash(props = {}) {
  const view = render(<DashboardPage {...baseProps} {...props} />);
  await loaded();
  return view;
}

describe("DashboardPage (RTL)", () => {
  it("não mostra comparação falsa quando o avg não existe", async () => {
    serve({ over: { spending_by_category: { rows: [categoryRow({ tagId: "c1", name: "Alimentação", amount: 220, share: 100 })], total: money(220) } } });
    await renderDash();
    const row = await screen.findByText("Alimentação");
    expect(row).toBeInTheDocument();
    expect(screen.getByText("R$ 220,00")).toBeInTheDocument();
    expect(screen.queryByText(/\+22%/)).not.toBeInTheDocument();
    expect(screen.queryByText("referência")).not.toBeInTheDocument();
  });

  it("com o período anterior, o card não desenha mais legenda nem comparativo por linha (decisão #373)", async () => {
    // O servidor não manda mais o período anterior ao card: a linha traz só valor e fatia.
    serve({ over: { spending_by_category: { rows: [categoryRow({ tagId: "c1", name: "Alimentação", amount: 220, share: 100 })], total: money(220) } } });
    await renderDash();
    const row = (await screen.findByText("Alimentação")).closest('[data-testid="where-row"]');
    expect(row).toHaveTextContent("R$ 220,00 · 100%");
    expect(row).not.toHaveTextContent("+22%");
    expect(screen.queryByText("referência")).not.toBeInTheDocument();
    expect(screen.queryByText("acima")).not.toBeInTheDocument();
  });
});

/**
 * Issue #87 — no celular o card não pode estourar a largura da tela (scroll horizontal é
 * proibido pelo shell). O card principal vira uma coluna só e cada filho pode encolher
 * (`minWidth: 0`); jsdom não faz layout, então a prova é o que o próprio componente escreveu.
 */
describe("DashboardPage — issue #87: card principal em uma coluna no celular", () => {
  it("a grade do card tem uma coluna só e os blocos podem encolher", async () => {
    await renderDash({ stateCtrl: { mounted: true, isMobile: true }, organizationId: "org-mobile-87" });
    const card = screen.getByTestId("dashboard-main-card");
    expect(card.style.gridTemplateColumns).toBe("1fr");
    for (const block of Array.from(card.children)) expect(block.style.minWidth).toBe("0px");
  });
});

/**
 * Régua do gráfico de ritmo: o hook desenha a projeção até a maior de (receita, despesa);
 * quando a renda do perfil é a régua (a receita do mês ainda não entrou), a linha termina
 * nela — a mesma renda que a barra do card usa.
 */
describe("DashboardPage — gráfico de ritmo e barra antes de a receita do mês entrar", () => {
  // Caso real (conta demo saudável, 02/11): salário cai no dia 5, renda R$ 9.200, R$ 157,60
  // gastos em 2 dias. O relógio fica em 02/11/2026 para o tamanho do mês não depender de quando a suíte roda.
  beforeEach(() => {
    vi.setSystemTime(deviceAheadOfOrg(new Date(2026, 10, 2, 10, 0, 0)));
  });

  // O servidor entrega a renda de referência (`totals.income_reference`) e o previsto: aqui a renda vem do perfil, a receita é zero.
  const noIncome = { today: "2026-11-02", totalIncome: 0, spent: 157.6 };
  const renderAt = async (options, declaredIncome) => {
    serve({ ...options, declaredIncome });
    await renderDash({ organizationId: "org-no-income-yet" });
  };
  const chartPoints = () => JSON.parse(screen.getByTestId("composed-chart").dataset.points);

  it("sem receita ainda, a projeção termina na renda e a barra mede contra ela", async () => {
    await renderAt(noIncome, 9200);
    expect(chartPoints().at(-1).proj).toBe(9200);
    expect(screen.getByTestId("overview-income-bar").textContent.replace(/\s+/g, " ")).toContain("R$ 157,60 de R$ 9.200,00 da sua renda");
    expect(screen.getByTestId("overview-income-fill")).toHaveAttribute("data-tone", "green");
  });

  it("durante uma recarga a barra mantém o ritmo anterior inteiro (não esvazia, não mede contra totais velhos)", async () => {
    await renderAt(noIncome, 9200);
    expect(screen.getByTestId("overview-income-fill")).toHaveAttribute("data-tone", "green");

    // Recarga: o resumo anterior segue na tela, e o ritmo que o acompanha também — inteiro:
    // nem a largura nem o tom vão a zero/"none" (a barra não esvazia e reenche a cada recarga).
    api.state.delayMs = 400;
    cleanup();
    const view = render(<DashboardPage {...baseProps} organizationId="org-no-income-yet" transactionsRefreshToken={0} />);
    await loaded();
    const widthBefore = screen.getByTestId("overview-income-fill").style.width;
    view.rerender(<DashboardPage {...baseProps} organizationId="org-no-income-yet" transactionsRefreshToken={1} />);
    expect(screen.getByTestId("overview-income-fill")).toHaveAttribute("data-tone", "green");
    expect(screen.getByTestId("overview-income-fill").style.width).toBe(widthBefore);
    expect(widthBefore).not.toBe("0%");
    await waitFor(() => expect(screen.getByTestId("overview-income-fill")).toHaveAttribute("data-tone", "green"));
  });

  it("sem renda declarada, o gráfico não inventa previsto: nenhum ponto de previsto (#372)", async () => {
    await renderAt(noIncome, null);
    const points = chartPoints();
    expect(points).toHaveLength(30);
    expect(points.every((p) => p.proj == null)).toBe(true);
    expect(points.some((p) => p.real != null)).toBe(true);
  });

  it("totais desconhecidos: a renda não vira zero gasto na barra", async () => {
    // Totais que o servidor não soube calcular (`known: false`, dinheiro `null`): a barra mostra "—", nunca zero.
    serve({
      today: "2026-11-02",
      declaredIncome: 9200,
      over: { totals: { known: false, income: null, gross_expenses: null, refunds: null, expenses: null, result: null } },
    });
    render(<DashboardPage {...baseProps} organizationId="org-unknown" />);
    await waitFor(() => expect(screen.getByTestId("overview-income-bar").textContent).toContain("— de R$ 9.200,00"));
  });
});

describe("DashboardPage — recarrega depois de uma transação (#264)", () => {
  it("o token de transação salva pede o overview de novo, do mesmo período (a projeção de 14 dias vem na mesma chamada)", async () => {
    const props = { ...baseProps, organizationId: "org-refresh" };
    const { rerender } = render(<DashboardPage {...props} transactionsRefreshToken={0} />);
    await loaded();
    await waitFor(() => expect(api.calls.overview).toHaveLength(1));
    rerender(<DashboardPage {...props} transactionsRefreshToken={1} />);
    await waitFor(() => expect(api.calls.overview).toHaveLength(2));
    expect(api.calls.overview[1]).toMatchObject({ date_start: "2026-04-01", date_end: "2026-04-30", upcoming_days: "14" });
  });
});
