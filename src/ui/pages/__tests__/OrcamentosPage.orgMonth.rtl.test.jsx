/** @vitest-environment jsdom */
import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";

/**
 * T22: na virada do mês o aparelho (UTC) já está em 01/04 e a organização (São Paulo) ainda em 31/03. O mês escrito sobre os
 * orçamentos vem do `today` da organização (os números vêm do backend nesse mesmo mês). Provedor de verdade, sem mock do hoje.
 */
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn(), useSearch: () => ({}) }));
vi.mock("../../../api/overviewAlerts", () => ({ getOverviewAlerts: vi.fn(() => Promise.resolve({ alerts: [] })) }));
vi.mock("../../features/budgets/BudgetHistoryChart.jsx", () => ({ BudgetHistoryChart: () => null }));

import { OrcamentosPage } from "../OrcamentosPage.jsx";
import { ActiveOrganizationProvider } from "../../time/ActiveOrganizationProvider.jsx";

const ORG = { id: "org-1", name: "Org", base_currency: "BRL", timezone: "America/Sao_Paulo", timezone_confirmed: true, today: "2026-03-31" };
const server = setupServer(
  http.get("*/v1/organizations/:id", () => HttpResponse.json(ORG)),
  http.get("*/v1/budgets", () => HttpResponse.json({ budgets: [], summary: { total_budgeted: 0, total_spent: 0, total_remaining: 0, budgets_exceeded: 0, budgets_warning: 0, budgets_ok: 0 } })),
  http.get("*/v1/tags", () => HttpResponse.json({ tags: [], total: 0 })),
  http.get("*/v1/analytics/monthly-evolution", () => HttpResponse.json({ months: [] })),
  http.get("*", () => HttpResponse.json({ detail: "indisponível" }, { status: 503 })),
);
beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
afterAll(() => server.close());
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-04-01T01:00:00Z")); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("Orçamentos — o mês do cabeçalho é o da organização", () => {
  it("organização em 31/03 e aparelho em 01/04: o cabeçalho diz Março 2026", async () => {
    render(<ActiveOrganizationProvider organizationId="org-1" initialOrganization={ORG}><OrcamentosPage organizationId="org-1" dataMode="live" /></ActiveOrganizationProvider>);
    await waitFor(() => expect(screen.getByText("Março 2026")).toBeTruthy());
    expect(screen.queryByText("Abril 2026")).toBeNull();
  });
});
