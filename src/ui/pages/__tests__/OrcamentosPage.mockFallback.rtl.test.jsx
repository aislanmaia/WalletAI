/** @vitest-environment jsdom */
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

/**
 * Demo/mock data (no real organization): picking a category in "Novo orçamento" still pre-fills the
 * demo category's own `limite`. Only the hardcoded suggestedLimit table was removed, not this fallback.
 */
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn(), useSearch: () => ({}) }));
vi.mock("../../../api/overviewAlerts", () => ({ getOverviewAlerts: vi.fn(() => Promise.resolve({ alerts: [] })) }));
vi.mock("../../features/budgets/BudgetHistoryChart.jsx", () => ({ BudgetHistoryChart: () => null }));

import { OrcamentosPage } from "../OrcamentosPage.jsx";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

afterEach(cleanup);

describe("Orçamentos — modo demo", () => {
  it("escolher uma categoria preenche o limite com o `limite` da categoria demo (fallback mantido)", async () => {
    render(<OrcamentosPage dataMode="empty" />);
    fireEvent.click(await screen.findByRole("button", { name: /Novo/ }));
    fireEvent.click(await screen.findByText("Alimentação"));
    expect(screen.getByLabelText("Limite mensal")).toHaveValue("1.200,00");
    expect(screen.queryByRole("button", { name: /Sua média/ })).toBeNull();
  });
});
