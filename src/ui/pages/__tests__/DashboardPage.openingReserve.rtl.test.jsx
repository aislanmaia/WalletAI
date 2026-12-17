/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { readShape, writeShape } from "../../features/dashboard/dashboardShape.js";
import { FAKE_TODAY, FIXTURE_ORG_ID, overviewApi } from "../../../test/fakeOverviewApi.js";
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * Linha "O período começou com saldo": o lugar dela fica reservado (esqueleto) enquanto a resposta não chega, quando a
 * última visita tinha a linha. O saldo de abertura agora vem NA MESMA resposta do `GET /v1/overview` (`balance.opening`),
 * então não existe mais a leitura separada que chegava depois do resto. A rede é dublada (MSW) com a resposta ADIADA
 * por uma promessa que o teste resolve.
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
  vi.setSystemTime(deviceAheadOfOrg(FAKE_TODAY));
  localStorage.clear();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const serve = (options = {}) => {
  api = overviewApi(options);
  server.resetHandlers(...api.handlers);
  return api;
};

function renderDash() {
  return render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: false }} dataMode="live" organizationId={FIXTURE_ORG_ID} declaredMonthlyIncome={4800} onNewTx={vi.fn()} />
    </FinclaPageContext.Provider>,
  );
}

/** O esqueleto da linha: o texto-amostra transparente que reserva a altura dela. */
const openingSkeleton = () => [...document.querySelectorAll("[data-testid='dashboard-main-card'] .fincla-skel")].filter((el) => el.textContent === "O período começou com saldo de 0.000,00");

describe("linha 'O período começou com saldo' reservada enquanto a resposta não chega", () => {
  it("com o formato guardado dizendo que a linha existe, ela é esqueleto (o lugar fica reservado), não um vão que depois empurra a barra; ao chegar vira a linha de verdade", async () => {
    writeShape(FIXTURE_ORG_ID, { hasOpening: true });
    let release;
    serve();
    api.state.gate = new Promise((r) => { release = r; });
    renderDash();
    await waitFor(() => expect(screen.getByTestId("dashboard-main-card")).toBeInTheDocument(), { timeout: 15000 });
    expect(screen.queryByTestId("overview-opening-balance")).toBeNull(); // a resposta ainda não voltou
    expect(openingSkeleton()).toHaveLength(1);
    release();
    await waitFor(() => expect(screen.getByTestId("overview-opening-balance")).toBeTruthy(), { timeout: 15000 });
    expect(screen.getByTestId("overview-saiu")).toHaveTextContent("2.150,40");
    expect(openingSkeleton()).toHaveLength(0);
  }, 30000);

  it("sem a linha na última visita, não há esqueleto dela; e a resposta SEM saldo de abertura regrava o formato como 'sem linha'", async () => {
    writeShape(FIXTURE_ORG_ID, { hasOpening: false });
    serve({ overview: { balance: { opening: null } } });
    renderDash();
    await waitFor(() => expect(screen.getByTestId("dashboard-main-card")).toBeInTheDocument());
    expect(openingSkeleton()).toHaveLength(0);
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("2.150,40"), { timeout: 15000 });
    expect(screen.queryByTestId("overview-opening-balance")).toBeNull();
    expect(readShape(FIXTURE_ORG_ID).hasOpening).toBe(false);
  }, 30000);

  it("a resposta COM saldo de abertura mostra a linha e grava o formato como 'com linha'", async () => {
    writeShape(FIXTURE_ORG_ID, { hasOpening: false });
    serve();
    renderDash();
    await waitFor(() => expect(screen.getByTestId("overview-opening-balance")).toBeTruthy(), { timeout: 15000 });
    await waitFor(() => expect(readShape(FIXTURE_ORG_ID).hasOpening).toBe(true));
  }, 30000);
});
