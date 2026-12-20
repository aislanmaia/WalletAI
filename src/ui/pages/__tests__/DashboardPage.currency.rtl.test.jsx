/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { setupServer } from "msw/node";

import { DashboardPage } from "../DashboardPage.jsx";
import { clearDashboardCache } from "../../features/dashboard/dashboardCache.js";
import { categoryRow, money } from "../../../test/fakeOverviewApi.js";
import { APRIL_TODAY as FAKE_TODAY, balanceOf, deferred, orgGate, periodApi, txItem, upcomingItem } from "../../../test/fakeOverviewScreenB.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * #310 — com a base da organização em dólar, a Visão Geral escrevia "R$ 5.092,19" no
 * headline enquanto a linha de baixo dizia "Disponível US$ 5.092,19". Os valores já
 * vêm convertidos para a base pela API; o defeito era só a unidade, chapada em real.
 *
 * Tudo vem da rede (MSW): a moeda base (`GET /organizations/{id}`) e os números do
 * período (`GET /v1/overview`, já na moeda base). O que a tela ESCREVE é o que o código de produção faz com essas respostas.
 */

// O eixo e o tooltip do gráfico de ritmo também escrevem dinheiro: os dublês
// chamam o formatador de verdade para que a unidade deles apareça no DOM.
vi.mock("recharts", async () => {
  const { cloneElement } = await import("react");
  return {
    ResponsiveContainer: ({ children }) => <div>{children}</div>,
    CartesianGrid: () => null,
    ComposedChart: ({ children }) => <div>{children}</div>,
    Line: () => null,
    ReferenceLine: () => null,
    XAxis: () => null,
    // O recharts chama `tickFormatter(valor, índice)`.
    YAxis: ({ tickFormatter }) => <span data-testid="y-tick">{tickFormatter?.(0, 0)}|{tickFormatter?.(2000, 1)}</span>,
    Tooltip: ({ content }) => (
      <div data-testid="rhythm-tooltip">
        {cloneElement(content, {
          active: true,
          label: 1,
          payload: [{ name: "real", value: 12.5, color: "#000", payload: { dayLabel: "Dia 1" } }],
        })}
      </div>
    ),
  };
});

const ORG = "33333333-3333-4333-8333-333333333333";
const server = setupServer();
let api;

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());

/** Sobe a API com o baseline do arquivo (org em USD, uma conta de US$ 5.092,19) + o que o teste muda. */
function serve({ baseCurrency = "USD", over = {}, ...options } = {}) {
  api = periodApi({
    baseCurrency,
    totalIncome: 1630.17,
    spent: 27.93,
    ...options,
    over: {
      balance: balanceOf({ total: 5092.19, currency: baseCurrency }),
      recent_transactions: { items: [txItem({ id: 1, description: "Mercado", value: 27.93, currency: baseCurrency, date: "2026-04-10", category: "Alimentação" })] },
      spending_by_category: { rows: [categoryRow({ tagId: "1", name: "Alimentação", amount: 27.93, share: 100, currency: baseCurrency })], total: money(27.93, baseCurrency) },
      ...over,
    },
  });
  server.resetHandlers(...api.handlers);
  return api;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(FAKE_TODAY);
  localStorage.clear();
  clearDashboardCache();
  serve();
});

afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

function renderDash(props = {}) {
  return render(
    <DashboardPage
      onNav={vi.fn()}
      stateCtrl={{ mounted: true, isMobile: false }}
      dataMode="live"
      organizationId={ORG}
      onNewTx={vi.fn()}
      {...props}
    />,
  );
}

/** O padrão do vi.waitFor é 1 s: com vários vitest em paralelo a Visão Geral inteira leva mais e o teste via "—" (carregando). */
const waitUnderLoad = (fn) => vi.waitFor(fn, { timeout: 10000 });

describe("DashboardPage — valores na moeda base da organização (#310)", () => {
  it("base USD: o headline e todo o resto saem em US$, nenhum R$ na tela", async () => {
    const { container } = renderDash();
    await waitUnderLoad(() =>
      expect(screen.getByTestId("dashboard-headline-saldo-conta")).toHaveTextContent("US$ 5.092,19"),
    );

    expect(screen.getByTestId("dashboard-headline-resultado")).toHaveTextContent("US$ 1.602,24");
    expect(screen.getAllByText("US$ 1.630,17").length).toBeGreaterThan(0); // receitas
    expect(screen.getByTestId("y-tick")).toHaveTextContent("US$ 0|2 mil");
    expect(screen.getByTestId("rhythm-tooltip")).toHaveTextContent("US$ 12,50");
    // O balão do ritmo escreve reais inteiros, como a prancha (F-30), na moeda e no agrupamento da base; os centavos ficam no card e no aria-label do gráfico.
    expect(screen.getByTestId("rhythm-label-spent").textContent).toMatch(/^Gasto US\$ \d{1,3}(\.\d{3})*$/);
    expect(container.textContent).not.toMatch(/R\$/);
  });

  it("base EUR: escreve €", async () => {
    serve({ baseCurrency: "EUR" });
    const { container } = renderDash();
    await waitUnderLoad(() =>
      expect(screen.getByTestId("dashboard-headline-saldo-conta")).toHaveTextContent("€ 5.092,19"),
    );
    expect(container.textContent).not.toMatch(/R\$/);
  });

  it("base BRL: a saída continua byte a byte a de antes", async () => {
    serve({ baseCurrency: "BRL" });
    renderDash();
    await waitUnderLoad(() =>
      expect(screen.getByTestId("dashboard-headline-saldo-conta")).toHaveTextContent("R$ 5.092,19"),
    );
    expect(screen.getByTestId("y-tick")).toHaveTextContent("R$ 0|2 mil");
    expect(screen.getByTestId("rhythm-tooltip")).toHaveTextContent("R$ 12,50");
  });

  it("enquanto a base não chega, nenhum valor aparece em R$ e nenhum travessão afirma 'sem valor': é esqueleto", async () => {
    const org = deferred();
    server.use(orgGate(org.promise, "USD"));
    const { container } = renderDash();
    expect(container.textContent).not.toMatch(/R\$/);
    expect(screen.getByTestId("dashboard-headline-saldo-conta")).not.toHaveTextContent("—");
    expect(screen.getByTestId("dashboard-headline-saldo-conta")).toHaveAttribute("aria-busy", "true");
    org.resolve();
    await waitUnderLoad(() =>
      expect(screen.getByTestId("dashboard-headline-saldo-conta")).toHaveTextContent("US$ 5.092,19"),
    );
  });
});

/**
 * BUG-05 (QA do Exportar, CT-26): org em BRL com uma conta em USD. "Últimas
 * Transações" e "Gastos por Categoria" escreviam "R$ 50,00" para uma despesa de
 * US$ 50 — formatavam toda LINHA na moeda base. Uma linha é o dinheiro dela.
 */
describe("DashboardPage — cada linha na moeda dela (BUG-05)", () => {
  it("lançamento e débito em US$ saem em US$; o total de débitos não soma moedas", async () => {
    serve({
      baseCurrency: "BRL",
      over: {
        balance: balanceOf({ total: 5092.19, currency: "BRL" }),
        recent_transactions: {
          items: [
            txItem({ id: 1, description: "Loja NY", value: 50, currency: "USD", date: "2026-04-10", category: "Compras" }),
            txItem({ id: 2, description: "Padaria", value: 30, currency: "BRL", date: "2026-04-09", category: "Alimentação" }),
          ],
        },
        // O servidor soma o total dos próximos débitos POR MOEDA (nunca R$ 120).
        upcoming_recurring: {
          items: [
            upcomingItem({ id: "d1", date: "2026-04-19", description: "Streaming", value: 20, currency: "USD" }),
            upcomingItem({ id: "d2", date: "2026-04-22", description: "Aluguel", value: 100, currency: "BRL" }),
          ],
          total_by_currency: [money(100, "BRL"), money(20, "USD")],
        },
        spending_by_category: { rows: [], total: money(0, "BRL") },
      },
    });
    const { container } = renderDash();
    await waitUnderLoad(() =>
      expect(screen.getByTestId("dashboard-headline-saldo-conta")).toHaveTextContent("R$ 5.092,19"),
    );
    await vi.waitFor(() => expect(container.textContent).toContain("R$ 100,00 + US$ 20,00"));
    expect(container.textContent).toContain("−US$ 50,00");
    expect(container.textContent).not.toContain("R$ 50,00");
    expect(container.textContent).toContain("−R$ 30,00");
    expect(container.textContent).toContain("US$ 20,00");
    expect(container.textContent).not.toContain("R$ 120,00");
  });

  it("categoria sem total convertido (sem cotação) mostra travessão, não zero", async () => {
    // Sem cotação o servidor manda o total da categoria como `null`.
    serve({
      baseCurrency: "BRL",
      over: {
        balance: balanceOf({ total: 5092.19, currency: "BRL" }),
        recent_transactions: { items: [] },
        spending_by_category: { rows: [{ ...categoryRow({ tagId: "1", name: "Viagem", amount: 0 }), amount: null }], total: null },
      },
    });
    renderDash();
    const row = await screen.findByText("Viagem");
    expect(row.parentElement.parentElement).toHaveTextContent("—");
    expect(row.parentElement.parentElement).not.toHaveTextContent("R$ 0,00");
  });

  it("categoria sem conversão mostra as somas por moeda lado a lado, sem somar", async () => {
    // Duas moedas na mesma categoria e nenhuma cotação para convertê-las: o servidor manda as partes (`by_currency`).
    serve({
      baseCurrency: "BRL",
      over: {
        balance: balanceOf({ total: 5092.19, currency: "BRL" }),
        recent_transactions: { items: [] },
        spending_by_category: { rows: [{ ...categoryRow({ tagId: "1", name: "Viagem", amount: 0 }), amount: null, by_currency: [money(190.4, "BRL"), money(225.6, "USD")] }], total: null },
      },
    });
    renderDash();
    const row = await screen.findByText("Viagem");
    expect(row.parentElement.parentElement).toHaveTextContent("R$ 190,40 + US$ 225,60");
    expect(row.parentElement.parentElement).not.toHaveTextContent("R$ 416,00");
  });
});

/* QA display-and-pagination BUG-04: valores do card com as casas da moeda (nunca um inteiro cru
   como "R$ 1063") e o milhar do idioma, em qualquer moeda base. */
describe("DashboardPage — valores do card com milhar e casas da moeda", () => {
  it.each([
    ["BRL", "R\\$"],
    ["USD", "US\\$"],
    ["EUR", "€"],
  ])("base %s", async (code, symbol) => {
    serve({ baseCurrency: code, totalIncome: 30000, spent: 29876.54 });
    renderDash();
    await waitUnderLoad(() => expect(screen.getByTestId("overview-saiu").textContent).toMatch(new RegExp(`^${symbol} 29\\.876,54$`)));
    expect(screen.getByTestId("overview-entrou").textContent).toMatch(new RegExp(`^${symbol} 30\\.000,00$`));
    expect(screen.getByTestId("overview-resultado").textContent).toMatch(new RegExp(`^\\+${symbol} 123,46$`));
    // O balão do gráfico escreve o valor arredondado para o inteiro, com o símbolo da moeda base (F-30 / #372).
    await waitUnderLoad(() => expect(screen.getByTestId("rhythm-label-spent").textContent).toMatch(new RegExp(`^Gasto ${symbol} \\d{1,3}(\\.\\d{3})*$`)));
    expect(screen.getByTestId("rhythm-label-spent").textContent).not.toMatch(/ \d{4,}$/);
  });
});
