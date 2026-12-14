/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";

/**
 * #377 (pendência do review da #582): com um ajuste de mês ativo, `amount` é o limite do MÊS e
 * `base_amount` o normal. Editar e salvar sem mexer não pode transformar o ajuste em limite de
 * todos os meses. API dublada pela rede (MSW); o hook de dados e o mapeamento rodam de verdade.
 */
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn(), useSearch: () => ({}) }));
// The page reads the 3-month averages from the overview alerts: never hit the real API.
vi.mock("../../../api/overviewAlerts", () => ({ getOverviewAlerts: vi.fn(() => Promise.resolve({ alerts: [] })) }));
vi.mock("../../features/budgets/BudgetHistoryChart.jsx", () => ({ BudgetHistoryChart: () => null }));

import { OrcamentosPage } from "../OrcamentosPage.jsx";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

const money = (amount) => ({ amount, currency: "BRL" });
const patches = [];
const server = setupServer(
  http.get("*/v1/organizations/:id", ({ params }) => HttpResponse.json({ id: params.id, name: "Org", base_currency: "BRL" })),
  http.get("*/v1/budgets", () => HttpResponse.json({
    budgets: [{
      id: "b1", organization_id: "org-1", tag_id: "t1", tag_name: "Moradia", tag_color: null,
      amount: money("800.00"), base_amount: money("1500.00"),
      month_limit: { month: "2026-04", amount: money("800.00") },
      spent_amount: money("300.00"), remaining_amount: money("500.00"),
      status: "ok", period_type: "monthly", is_active: true, usage_percent: 37,
      created_at: "2026-01-01T00:00:00", updated_at: "2026-01-01T00:00:00", start_date: null, end_date: null,
    }],
    summary: { total_budgeted: 0, total_spent: 0, total_remaining: 0, budgets_exceeded: 0, budgets_warning: 0, budgets_ok: 1 },
  })),
  http.patch("*/v1/budgets/:id", async ({ request, params }) => {
    patches.push({ id: params.id, org: new URL(request.url).searchParams.get("organization_id"), body: await request.json() });
    return HttpResponse.json({});
  }),
  http.get("*/v1/tags", () => HttpResponse.json({ tags: [], total: 0 })),
  http.get("*/v1/analytics/monthly-evolution", () => HttpResponse.json({ months: [] })),
  // O resto: fora do escopo.
  http.get("*", () => HttpResponse.json({ detail: "indisponível" }, { status: 503 })),
);
beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
afterAll(() => server.close());
afterEach(() => {
  cleanup();
  patches.length = 0;
});

describe("Orçamentos — editar com ajuste de mês ativo", () => {
  it("preenche o limite NORMAL (1.500,00, não 800,00) e salva sem mexer com o normal, não com o do mês", async () => {
    render(<OrcamentosPage organizationId="org-1" dataMode="live" />);
    fireEvent.click(await screen.findByRole("button", { name: "Editar limite de Moradia" }));
    expect(await screen.findByLabelText("Limite mensal")).toHaveValue("1.500,00");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches).toEqual([{ id: "b1", org: "org-1", body: { amount: 1500 } }]);
  });
});
