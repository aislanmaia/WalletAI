/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { clearDashboardCache } from "../../features/dashboard/dashboardCache.js";
import { invoiceItem, money } from "../../../test/fakeOverviewApi.js";
import { APRIL_TODAY as FAKE_TODAY, balanceOf, periodApi, situation } from "../../../test/fakeOverviewScreenB.js";

import contract from "../../../api/__fixtures__/overview_alerts.example.json";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";

/**
 * Celular: a ação do estado fica logo abaixo da linha do aviso que ela resolve (BUG-02, decisão 11).
 * Fatura que vence hoje (fechada) => ação "Marcar como paga" resolve o aviso "Fatura do Principal vence hoje".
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
  clearDashboardCache();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const [DELIVERY, LAZER] = contract.overview_alerts.alerts;
const above = (n) => ({ ...DELIVERY, id: `${DELIVERY.id}-${n}`, category: { ...DELIVERY.category, tag_id: `tag-${n}`, name: `Extra ${n}` } });

/** O aviso de fatura (`invoice_due`) como o servidor o manda: urgente quando vence hoje. */
const INVOICE_ALERT = {
  id: "invoice-due-7", level: "urgent", type: "invoice_due",
  category: null, budget: null, trend: null, income: null, result: null, on_track_categories: [], on_track_baseline_months: [], largest_transactions: [],
  invoice: { card_id: 7, public_id: "00000000-0000-4000-8000-000000000007", card_description: "Principal", brand: "Visa", last4: "4821", short_name_needs_last4: false, invoice_month: "2026-04", status: "closed", due_date: "2026-04-15", days_until_due: 0, amount: money(1638.25) },
  average_per_transaction: null, average_per_transaction_whole: null, consolidation: null, expense_consolidation: null,
};
/** A fatura que vence hoje: a frase do topo (`invoice_due_today`) e o card das faturas. */
const DUE_TODAY = {
  assessment: {
    situation: situation("invoice_due_today", { card_id: 7, public_id: INVOICE_ALERT.invoice.public_id, invoice_month: "2026-04", amount: money(1638.25), invoice_status: "closed", can_mark_paid: true, card_description: "Principal", brand: "Visa", last4: "4821", short_name_needs_last4: false }, "urgent"),
    verdict: "urgent",
    status: "needs_attention",
  },
  invoices_due: {
    state: "has_due",
    card_count: 1,
    failed_card_count: 0,
    items: [invoiceItem({ card_id: 7, public_id: INVOICE_ALERT.invoice.public_id, invoice_month: "2026-04", due_date: "2026-04-15", closing_date: "2026-04-10", amount: money(1638.25), status: "closed", days_until_due: 0, due_soon: true, can_mark_paid: true })],
    total_due_by_currency: [money(1638.25)],
    failed_cards: [],
  },
};
/** O bloco de avisos: os itens já na ordem do servidor e a linha "Bom" do ritmo (um ponto em dia). */
const alertsBlock = (items) => ({
  items,
  counts: { urgent: items.filter((a) => a.level === "urgent").length, attention: items.filter((a) => a.level === "attention").length, on_track: 0 },
  all_clear: false,
  highest_budget_usage_percent: 86,
  budgets_comfortable: false,
  rhythm_row: { level: "on_track" },
  on_track_summary: { count: 1, includes_result: true, categories_count: null },
});
/** A frase do topo quando a ação é "Ver Lazer →": o aviso de orçamento perto do limite (`budget_near_limit`). */
const LAZER_SITUATION = {
  assessment: {
    situation: situation("budget_near_limit", { alert_id: LAZER.id, category: LAZER.category, usage_percent: 86, days_remaining: 15 }, "attention"),
    verdict: "attention",
    status: "needs_attention",
  },
};

function serve(over = {}, options = {}) {
  const api = periodApi({
    totalIncome: 1000,
    spent: 400,
    declaredIncome: 4800,
    over: { balance: balanceOf({ accounts: [{ id: "a0", name: "Conta corrente", institution: "Banco", balance: 5000 }] }), ...over },
    ...options,
  });
  server.resetHandlers(...api.handlers);
}

async function renderMobile() {
  render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: true }} dataMode="live" organizationId="org-mobile-action" onNewTx={vi.fn()} />
    </FinclaPageContext.Provider>,
  );
  await screen.findByTestId("dashboard-main-card");
}

/** A coluna do card como lista de blocos: cada linha de aviso ("L: texto") e a ação ("ACAO: rótulo"), na ordem da tela. */
const sequence = () => {
  const card = screen.getByTestId("overview-card-right-column");
  return [...card.querySelectorAll("[data-testid=alerts-line], [data-testid=overview-statement-action]")].map((el) =>
    el.dataset.testid === "alerts-line" ? `L: ${el.textContent.replace(/\s+/g, " ").trim()}` : `ACAO: ${el.textContent.trim()}`,
  );
};

describe("celular: a ação do estado logo abaixo do aviso que ela resolve", () => {
  it("aviso já à vista: a ação fica colada nele, com outra linha depois dela", async () => {
    serve({ ...DUE_TODAY, alerts: alertsBlock([INVOICE_ALERT, LAZER]) });
    await renderMobile();
    await waitFor(() => expect(screen.getAllByTestId("overview-statement-action")).toHaveLength(1));
    await waitFor(() => expect(sequence()[0]).toBe("L: UrgenteFatura do Principal vence hoje"));
    expect(sequence()).toEqual([
      "L: UrgenteFatura do Principal vence hoje",
      "ACAO: Marcar como paga",
      "L: AtençãoLazer em 86% do orçamento",
      expect.stringMatching(/^L: Bom/),
    ]);
  });

  it("aviso que cairia no +N: ele sobe para as 3 linhas, a ação vem logo abaixo e o +N absorve outra", async () => {
    // 3 avisos Urgentes do servidor vêm antes do Lazer (86%): sem a regra, ele seria a 4ª linha e a ação ficaria sem o aviso à vista.
    serve({ ...LAZER_SITUATION, alerts: alertsBlock([above(1), above(2), above(3), LAZER]) });
    await renderMobile();
    await waitFor(() => expect(sequence()).toContain("ACAO: Ver Lazer →"));
    const seq = sequence();
    expect(seq.slice(0, 4)).toEqual([
      "L: UrgenteExtra 1 passou R$ 140 do limite",
      "L: UrgenteExtra 2 passou R$ 140 do limite",
      "L: AtençãoLazer em 86% do orçamento",
      "ACAO: Ver Lazer →",
    ]);
    expect(screen.getByTestId("alerts-more")).toHaveTextContent("+2 avisos");
  });

  it("sem aviso correspondente (avisos em erro): a ação fica no fim da coluna, fora do bloco de avisos", async () => {
    serve({ ...DUE_TODAY }, { sectionErrors: { alerts: "piece_failed" } });
    await renderMobile();
    const action = await screen.findByTestId("overview-statement-action");
    const column = screen.getByTestId("overview-card-right-column");
    expect(screen.queryByTestId("alerts-card")).toBeNull();
    expect(column.lastElementChild.contains(action)).toBe(true);
  });
});
