/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FAKE_TODAY, FIXTURE_ORG_ID, overviewApi } from "../../../test/fakeOverviewApi.js";
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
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

/**
 * A Visão Geral lida pela chamada única `GET /v1/overview` (PR "Tela"): a página, o hook REAL (`useOverview`) e a rede
 * dublada (MSW) com o exemplo do contrato. Relógio: 15/12/2026 (o dia da organização).
 */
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

function serve(options = {}) {
  api = overviewApi(options);
  server.resetHandlers(...api.handlers);
  return api;
}

const baseProps = { onNav: vi.fn(), stateCtrl: { mounted: true, isMobile: false }, dataMode: "live", organizationId: FIXTURE_ORG_ID, onNewTx: vi.fn() };
const mount = (props = {}) => render(<DashboardPage {...baseProps} {...props} />);
const loaded = () => waitFor(() => expect(screen.getByTestId("overview-entrou").textContent).not.toBe("—"));

describe("Visão Geral — uma chamada só", () => {
  it("a tela inteira sai de UMA chamada a /v1/overview, com o período, 4 recentes e 14 dias", async () => {
    mount();
    await loaded();
    await screen.findByTestId("where-it-went");
    await screen.findByTestId("recent-transactions");
    await screen.findByTestId("invoices-card");
    await new Promise((r) => setTimeout(r, 50));
    expect(api.calls.overview).toHaveLength(1);
    expect(api.calls.overview[0]).toMatchObject({ date_start: "2026-12-01", date_end: "2026-12-31", recent_limit: "4", upcoming_days: "14" });
    expect(api.calls.overview[0].organization_id).toBe(FIXTURE_ORG_ID);
  });
});

describe("Visão Geral — P10: o que deu certo continua na tela", () => {
  it("o resumo do mês falha: só o bloco dele mostra o erro; 'Para onde foi' e 'Últimas transações' seguem carregados", async () => {
    serve({ sectionErrors: { totals: "piece_failed" } });
    mount();
    await screen.findByText("Dados do mês indisponíveis");
    expect(await screen.findByTestId("where-it-went")).toHaveTextContent("Moradia");
    expect(screen.getByTestId("where-it-went")).toHaveTextContent("R$ 1.200,00");
    expect(screen.getByTestId("recent-transactions")).toHaveTextContent("Mercado (parcela 2/3)");
    expect(screen.queryByTestId("overview-entrou")).toBeNull();
  });
});

describe("Visão Geral — erro por seção", () => {
  it("'Para onde foi' falha: só ele erra, o resto segue; 'Tentar de novo' pede SÓ essa seção e ela volta", async () => {
    serve({ sectionErrors: { spending_by_category: "piece_failed" } });
    mount();
    const err = await screen.findByText("Não foi possível carregar os gastos por categoria.");
    await loaded();
    expect(screen.getByTestId("recent-transactions")).toHaveTextContent("Mercado (parcela 2/3)");
    expect(screen.queryByText("Não foi possível carregar as últimas transações.")).toBeNull();
    expect(api.calls.overview).toHaveLength(1);

    delete api.state.sectionErrors.spending_by_category;
    fireEvent.click(within(err.closest('[data-testid="section-error"]')).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.getByTestId("where-it-went")).toHaveTextContent("Moradia"));
    expect(api.calls.overview).toHaveLength(2);
    expect(api.calls.overview[1].sections).toBe("spending_by_category");
    expect(screen.queryByText("Não foi possível carregar os gastos por categoria.")).toBeNull();
  });

  it("'Últimas transações' falha: erro só no bloco dela, com a nova tentativa própria", async () => {
    serve({ sectionErrors: { recent_transactions: "piece_failed" } });
    mount();
    await screen.findByText("Não foi possível carregar as últimas transações.");
    await screen.findByTestId("where-it-went");
    delete api.state.sectionErrors.recent_transactions;
    fireEvent.click(within(screen.getByText("Não foi possível carregar as últimas transações.").closest('[data-testid="section-error"]')).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.getByTestId("recent-transactions")).toHaveTextContent("Mercado (parcela 2/3)"));
    expect(api.calls.overview.at(-1).sections).toBe("recent_transactions");
  });
});

describe("Visão Geral — a chamada inteira falha", () => {
  it("mostra a faixa de erro de hoje, com 'Tentar novamente' que pede de novo (e tudo volta)", async () => {
    serve({ fail: 500 });
    mount();
    const banner = (await screen.findByText(/Não foi possível carregar o dashboard agora/)).parentElement;
    expect(within(banner).getByRole("button", { name: "Tentar novamente" })).toBeInTheDocument();
    expect(banner).toHaveTextContent("API:");
    expect(screen.getByText("Dados do mês indisponíveis")).toBeInTheDocument();
    api.state.fail = null;
    fireEvent.click(within(banner).getByRole("button", { name: "Tentar novamente" }));
    await loaded();
    expect(screen.queryByText(/Não foi possível carregar o dashboard agora/)).toBeNull();
  });
});

describe("Visão Geral — troca de período", () => {
  it("o dado anterior fica na tela, esmaecido em 0,55, até o novo chegar (sem esqueleto)", async () => {
    mount();
    await loaded();
    let release;
    api.state.gate = new Promise((r) => { release = r; });
    fireEvent.click(document.querySelector('button[aria-haspopup="dialog"]'));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /Mês passado/ }));
    await waitFor(() => expect(screen.getByTestId("period-dim")).toHaveAttribute("aria-busy", "true"));
    expect(screen.getByTestId("period-dim").style.opacity).toBe("0.55");
    expect(screen.getByTestId("overview-entrou")).toHaveTextContent("4.800,00");
    expect(document.querySelectorAll("[data-phase]")).toHaveLength(0);
    release();
    await waitFor(() => expect(screen.getByTestId("period-dim")).not.toHaveAttribute("aria-busy", "true"));
    expect(api.calls.overview.at(-1)).toMatchObject({ date_start: "2026-11-01", date_end: "2026-11-30" });
  });
});

describe("Visão Geral — fatura paga agora (camada local)", () => {
  it("'Marcar como paga' grava, relê o overview e mostra 'Desfazer pagamento'; desfazer volta", async () => {
    mount();
    await loaded();
    const card = await screen.findByTestId("invoices-card");
    fireEvent.click(within(card).getByRole("button", { name: "Marcar como paga" }));
    await within(card).findByRole("button", { name: "Desfazer pagamento" });
    expect(api.calls.markPaid).toEqual([{ cardId: "7", year: "2026", month: "12" }]);
    await waitFor(() => expect(api.calls.overview.length).toBeGreaterThan(1));
    fireEvent.click(within(card).getByRole("button", { name: "Desfazer pagamento" }));
    await within(card).findByRole("button", { name: "Marcar como paga" });
    expect(api.calls.unmarkPaid).toEqual([{ cardId: "7", year: "2026", month: "12" }]);
  });
});
