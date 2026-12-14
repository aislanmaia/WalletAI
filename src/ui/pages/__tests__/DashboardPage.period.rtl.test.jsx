/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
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
 * Seletor de período na Visão Geral (#370): fica na linha da saudação, à direita, mostra os
 * dias exatos e o estado, e as setas ‹ › trocam o período que a tela consulta. API dublada
 * pela rede (MSW), hook de dados REAL. Relógio (só `Date`): 15/04/2026 10:00.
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
let summaryRequests = [];

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(deviceAheadOfOrg(FAKE_TODAY));
  localStorage.clear();
  summaryRequests = [];
  server.events.on("request:start", ({ request }) => {
    const u = new URL(request.url);
    // O resumo do PERÍODO (o de um dia só é a receita de hoje).
    if (u.pathname.endsWith("/transactions/summary") && u.searchParams.get("date_start") !== u.searchParams.get("date_end")) {
      summaryRequests.push([u.searchParams.get("date_start"), u.searchParams.get("date_end")]);
    }
  });
  const api = dashboardApi({
    summary: { ...defaultSummary(), total_transactions: 3 },
    balanceSummary: balanceSummary(5000),
    orgBalances: {
      as_of: "2026-04-15T12:00:00",
      total: { amount: "5000", currency: "BRL" },
      accounts: [apiAccountBalance({ id: "a0", name: "Conta corrente", balance: 5000, currency: "BRL" })],
    },
    accounts: [{ id: "a0", name: "Conta corrente", type: "checking", institution: "Banco", include_in_total: true }],
  });
  server.resetHandlers(...api.handlers);
});
afterEach(() => {
  server.events.removeAllListeners();
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const baseProps = {
  onNav: vi.fn(),
  stateCtrl: { mounted: true, isMobile: false },
  dataMode: "live",
  organizationId: "org-period",
  declaredMonthlyIncome: 4800,
  onNewTx: vi.fn(),
};

async function renderDash(props = {}) {
  const view = render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage {...baseProps} {...props} />
    </FinclaPageContext.Provider>,
  );
  await waitFor(() => expect(screen.queryByText("Carregando resumo…")).toBeNull());
  await screen.findByTestId("overview-greeting");
  return view;
}

const trigger = () => screen.getByRole("button", { name: /^Trocar período/ });

describe("seletor de período na Visão Geral", () => {
  it("fica no cabeçalho, junto da saudação, e a frase de legenda saiu", async () => {
    await renderDash();
    const header = screen.getByTestId("overview-header");
    expect(within(header).getByTestId("overview-greeting")).toBeTruthy();
    expect(within(header).getByRole("button", { name: /^Trocar período/ })).toBeTruthy();
    expect(screen.queryByText(/Os cards abaixo usam o período escolhido/)).toBeNull();
  });

  it("mostra o atalho e os dias exatos com o estado", async () => {
    await renderDash();
    expect(trigger()).toHaveTextContent("Este mês");
    expect(trigger()).toHaveTextContent("01/04 – 15/04 · em andamento");
  });

  it("‹ vai para o mês anterior inteiro, consulta esse intervalo e lembra a escolha na organização", async () => {
    const first = await renderDash();
    expect(screen.getByRole("button", { name: /Próximo período/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
    await waitFor(() => expect(trigger()).toHaveTextContent("01/03 – 31/03 · encerrado"));
    expect(trigger()).toHaveTextContent("Março");
    await waitFor(() => expect(summaryRequests.at(-1)).toEqual(["2026-03-01", "2026-03-31"]));
    expect(screen.getByRole("button", { name: "Próximo período" })).toBeEnabled();
    first.unmount();
    await renderDash();
    expect(trigger()).toHaveTextContent("Março");
    expect(trigger()).toHaveTextContent("01/03 – 31/03 · encerrado");
  });

  it("› de volta ao mês corrente = o mês inteiro: rótulo 'Abril', selo cortado em hoje, consulta igual à do 'Este mês'", async () => {
    await renderDash();
    fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
    await waitFor(() => expect(trigger()).toHaveTextContent("Março"));
    fireEvent.click(screen.getByRole("button", { name: "Próximo período" }));
    await waitFor(() => expect(trigger()).toHaveTextContent("Abril"));
    expect(trigger()).not.toHaveTextContent("Este mês");
    expect(trigger()).toHaveTextContent("01/04 – 15/04 · em andamento");
    // O mês inteiro e, junto, o recorte "até hoje" (os números do card são os de data <= hoje).
    await waitFor(() => expect(summaryRequests.slice(-2)).toEqual(expect.arrayContaining([["2026-04-01", "2026-04-30"], ["2026-04-01", "2026-04-15"]])));
    expect(screen.getByRole("button", { name: /Próximo período/ })).toBeDisabled();
  });

  it("no dia seguinte o mês corrente escolhido pelas setas continua 'Abril' e agora vai até o dia 16", async () => {
    const first = await renderDash();
    fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
    await waitFor(() => expect(trigger()).toHaveTextContent("Março"));
    fireEvent.click(screen.getByRole("button", { name: "Próximo período" }));
    await waitFor(() => expect(trigger()).toHaveTextContent("Abril"));
    first.unmount();
    vi.setSystemTime(deviceAheadOfOrg(new Date(2026, 3, 16, 10, 0, 0)));
    summaryRequests = [];
    await renderDash();
    expect(trigger()).toHaveTextContent("Abril");
    expect(trigger()).toHaveTextContent("01/04 – 16/04 · em andamento");
    // O mês inteiro e, junto, o recorte "até hoje" (os números do card são os de data <= hoje).
    await waitFor(() => expect(summaryRequests.slice(-2)).toEqual(expect.arrayContaining([["2026-04-01", "2026-04-30"], ["2026-04-01", "2026-04-16"]])));
  });

  it("o Personalizado só muda a tela no Aplicar", async () => {
    await renderDash();
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole("tab", { name: "Personalizado" }));
    const before = summaryRequests.length;
    fireEvent.click(document.querySelector('[data-ymd="2026-04-03"]'));
    fireEvent.click(document.querySelector('[data-ymd="2026-04-09"]'));
    await new Promise((r) => setTimeout(r, 50));
    expect(summaryRequests.length).toBe(before);
    expect(trigger()).toHaveTextContent("Este mês");
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    await waitFor(() => expect(summaryRequests.at(-1)).toEqual(["2026-04-03", "2026-04-09"]));
    expect(trigger()).toHaveTextContent("Período…");
    expect(trigger()).toHaveTextContent("03/04 – 09/04 · encerrado");
  });

  it("cada organização guarda o próprio período ao trocar de organização", async () => {
    const view = await renderDash({ organizationId: "org-a" });
    fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
    await waitFor(() => expect(trigger()).toHaveTextContent("Março"));
    const wrap = (id) => (
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...baseProps} organizationId={id} />
      </FinclaPageContext.Provider>
    );
    view.rerender(wrap("org-b"));
    await waitFor(() => expect(trigger()).toHaveTextContent("Este mês"));
    fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
    fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
    await waitFor(() => expect(trigger()).toHaveTextContent("Fevereiro"));
    view.rerender(wrap("org-a"));
    await waitFor(() => expect(trigger()).toHaveTextContent("Março"));
    view.rerender(wrap("org-b"));
    await waitFor(() => expect(trigger()).toHaveTextContent("Fevereiro"));
  });
});
