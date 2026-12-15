/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FAKE_TODAY, dashboardApi } from "../../../test/fakeDashboardApi.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * "Ver todas" de Últimas transações: LINK de verdade (href, Ctrl/Cmd+clique abre nova aba, clique simples navega no app)
 * para os Lançamentos NO PERÍODO que a Visão Geral está mostrando (fc_from/fc_to), como os links de "Para onde foi".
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
  vi.setSystemTime(FAKE_TODAY);
  localStorage.clear();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

function serve(overrides) {
  const api = dashboardApi(overrides);
  server.resetHandlers(
    http.get("*/v1/budgets", () =>
      HttpResponse.json({ budgets: [], summary: { total_budgeted: 0, total_spent: 0, total_remaining: 0, budgets_exceeded: 0, budgets_warning: 0, budgets_ok: 0 } }),
    ),
    ...api.handlers,
  );
}
function storePeriod(presetId, customStart = "2026-04-01", customEnd = "2026-04-30") {
  localStorage.setItem("fincla.dashboard.period.v1", JSON.stringify({ version: 1, orgs: { "org-rtl": { presetId, customStart, customEnd } } }));
}
async function renderDash(onNav, mobile = false) {
  render(<DashboardPage onNav={onNav} stateCtrl={{ mounted: true, isMobile: mobile }} dataMode="live" organizationId="org-rtl" onNewTx={vi.fn()} />);
  const card = await screen.findByTestId("recent-transactions");
  return card;
}
const seeAll = (card) => within(within(card).getByTestId("recent-tx-header")).getByRole("link", { name: "Ver todas" });

describe("Últimas transações: 'Ver todas' é um link para os Lançamentos do período da Visão Geral", () => {
  it.each([
    ["Este mês", "este_mes", undefined, undefined, "2026-04-01", "2026-04-30"],
    ["Mês passado", "mes_passado", undefined, undefined, "2026-03-01", "2026-03-31"],
    ["Personalizado", "personalizado", "2026-04-11", "2026-04-20", "2026-04-11", "2026-04-20"],
  ])("%s: href com fc_from/fc_to; clique simples navega no app com o mesmo período", async (_label, preset, cs, ce, from, to) => {
    if (preset !== "este_mes") storePeriod(preset, cs, ce);
    serve({});
    const onNav = vi.fn();
    const card = await renderDash(onNav);
    const link = seeAll(card);
    expect(link.tagName).toBe("A");
    expect(link).toHaveAttribute("href", `/transactions?fc_from=${from}&fc_to=${to}`);
    // clique simples: o app navega e o navegador NÃO segue o href (preventDefault → fireEvent devolve false)
    expect(fireEvent.click(link)).toBe(false);
    expect(onNav).toHaveBeenCalledTimes(1);
    expect(onNav).toHaveBeenCalledWith("transactions", { txFrom: from, txTo: to });
  });

  it("Ctrl/Cmd+clique, Shift e botão do meio não navegam pelo app (o navegador abre a nova aba)", async () => {
    serve({});
    const onNav = vi.fn();
    const link = seeAll(await renderDash(onNav));
    expect(fireEvent.click(link, { ctrlKey: true })).toBe(true);
    expect(fireEvent.click(link, { metaKey: true })).toBe(true);
    expect(fireEvent.click(link, { shiftKey: true })).toBe(true);
    expect(fireEvent.click(link, { button: 1 })).toBe(true);
    expect(onNav).not.toHaveBeenCalled();
  });

  it("celular: o mesmo link, com alvo de toque de 44 px", async () => {
    storePeriod("mes_passado");
    serve({});
    const link = seeAll(await renderDash(vi.fn(), true));
    expect(link).toHaveAttribute("href", "/transactions?fc_from=2026-03-01&fc_to=2026-03-31");
    expect(link.style.minHeight || link.style.height).toBeTruthy();
  });

  it("sem transações no período, o 'Ver todas' do estado vazio também leva o período", async () => {
    storePeriod("mes_passado");
    serve({ transactions: [] });
    const onNav = vi.fn();
    const card = await renderDash(onNav);
    await waitFor(() => expect(within(card).getByText("Nenhuma transação neste mês")).toBeInTheDocument());
    const empty = within(card).getAllByText("Ver todas").find((el) => !el.closest("[data-testid='recent-tx-header']"));
    fireEvent.click(empty);
    expect(onNav).toHaveBeenCalledWith("transactions", { txFrom: "2026-03-01", txTo: "2026-03-31" });
  });
});
