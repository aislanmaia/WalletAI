/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../../../pages/DashboardPage.jsx";
import { FAKE_TODAY, apiTransaction, dashboardApi } from "../../../../test/fakeDashboardApi.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * As marcas do eixo X são decididas por `planXTicks`; o recharts não pode descartar nenhuma por
 * conta própria (`interval={0}`). O recharts é dublado só para ler as props que o eixo recebe.
 */
const axisProps = vi.hoisted(() => ({ x: null }));
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>,
  CartesianGrid: () => null,
  ComposedChart: ({ children }) => <div>{children}</div>,
  Line: () => null,
  ReferenceLine: () => null,
  Tooltip: () => null,
  XAxis: (props) => { axisProps.x = props; return null; },
  YAxis: () => null,
}));

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 3, 29, 10)); // aparelho um dia à frente da organização (T22): hoje da organização = 28/04
  localStorage.clear();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

describe("RhythmSection — eixo X", () => {
  it("passa as marcas do planXTicks e manda o recharts não descartar nenhuma (interval 0)", async () => {
    const api = dashboardApi({
      summary: { total_income: 3000, total_expenses: 2000, total_refunds: 0, balance: 1000, total_transactions: 1 },
      transactions: [apiTransaction({ id: "t1", description: "Mercado", value: 2000, date: "2026-04-10" })],
    });
    server.resetHandlers(...api.handlers);
    render(<DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: false }} dataMode="live" organizationId="org-rtl" onNewTx={vi.fn()} declaredMonthlyIncome={4800} />);
    await screen.findByTestId("rhythm-label-spent");
    expect(axisProps.x.ticks).toEqual([1, 15, 28, 30]);
    expect(axisProps.x.interval).toBe(0);
  });
});
