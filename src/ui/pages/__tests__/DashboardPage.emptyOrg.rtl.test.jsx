/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { money } from "../../../test/fakeOverviewApi.js";
import { APRIL_TODAY as FAKE_TODAY, balanceOf, periodApi, situation } from "../../../test/fakeOverviewScreenB.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * Organização sem dado nenhum na Visão Geral, com a API (`GET /v1/overview`) dublada pela rede (MSW) e o hook de dados REAL.
 * Relógio (só `Date`): 15/04/2026 10:00.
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
  vi.setSystemTime(FAKE_TODAY);
  localStorage.clear();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const onNav = vi.fn();
const onNewTx = vi.fn();
const baseProps = {
  onNav,
  stateCtrl: { mounted: true, isMobile: false },
  dataMode: "live",
  organizationId: "org-overview",
  onNewTx,
};

async function renderDash(props = {}, user = { first_name: "Rafael" }) {
  const view = render(
    <FinclaPageContext.Provider value={{ pages: {}, user }}>
      <DashboardPage {...baseProps} {...props} />
    </FinclaPageContext.Provider>,
  );
  await waitFor(() => {
    expect(screen.queryByTestId("overview-accounts") ?? screen.queryByTestId("overview-balance-BRL")).toBeTruthy();
    expect(screen.queryByText("Carregando resumo…")).toBeNull();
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


const card = () => screen.getByTestId("dashboard-main-card");

/**
 * Estado vazio no padrão novo (SPEC 13b §3): organização sem nenhum dado renderiza A MESMA página, cada bloco no
 * seu estado vazio; nada de tela de boas-vindas à parte. O servidor devolve a organização vazia (sem lançamentos:
 * `totals.has_activity` falso e a frase `no_activity`).
 */
describe("Visão Geral — organização sem nenhum dado", () => {
  it("conta existe com saldo zero: saldo R$ 0,00 real, frase de 'começou', período sem lançamentos e blocos no estado vazio", async () => {
    api = periodApi({
      totalIncome: 0,
      spent: 0,
      over: {
        balance: balanceOf({ accounts: [{ id: "a0", name: "Conta", institution: "Banco", balance: 0 }], total: 0 }),
        assessment: { situation: situation("no_activity"), verdict: "good", status: "good" },
      },
    });
    server.resetHandlers(...api.handlers);
    await renderDash();
    expect(screen.queryByTestId("dashboard-empty-state")).toBeNull();
    expect(screen.getByTestId("dashboard-page")).toBeTruthy();
    expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("R$ 0,00");
    expect(screen.getByTestId("overview-statement")).toHaveTextContent("Abril começou com a conta no azul. Bom momento para registrar as primeiras contas do mês.");
    expect(screen.getByTestId("overview-no-activity")).toHaveTextContent("Ainda sem lançamentos neste período.");
    // Sem barra nem ritmo: não há gasto para comparar com o previsto.
    expect(screen.queryByTestId("overview-income-bar")).toBeNull();
    expect(screen.getByText("Desbloqueado com a primeira transação")).toBeTruthy();
  });

  it("sem conta nenhuma: o saldo é travessão (não sabemos), nunca R$ 0,00", async () => {
    // Sem conta, o servidor manda o saldo sem nenhuma moeda (`by_currency: []`), não um zero.
    api = periodApi({ totalIncome: 0, spent: 0 });
    server.resetHandlers(...api.handlers);
    render(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...baseProps} />
      </FinclaPageContext.Provider>,
    );
    expect(await screen.findByTestId("overview-no-activity", {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.queryByTestId("dashboard-empty-state")).toBeNull();
    expect(screen.getByTestId("dashboard-page")).toBeTruthy();
    expect(card()).not.toHaveTextContent("R$ 0,00");
  });
});
