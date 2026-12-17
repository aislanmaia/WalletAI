/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { clearDashboardCache } from "../../features/dashboard/dashboardCache.js";
import { money } from "../../../test/fakeOverviewApi.js";
import { APRIL_TODAY as FAKE_TODAY, balanceOf, periodApi, situation } from "../../../test/fakeOverviewScreenB.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * Troca de período: o dado anterior (saldo, etiqueta e frase do topo) fica na tela, esmaecido, até o novo chegar. A API é
 * dublada pela rede (MSW) e a resposta do período novo é ADIADA (promessa que o teste resolve) para olhar o meio do caminho.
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
  clearDashboardCache();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const serve = (options = {}) => {
  const api = periodApi({
    totalIncome: 1000,
    spent: 400,
    declaredIncome: 4800,
    over: {
      balance: balanceOf({ accounts: [{ id: "a1", name: "Conta corrente", institution: "Banco", balance: 5000 }] }),
      // Gastou R$ 2.000 abaixo do previsto (R$ 2.400 até hoje): o servidor manda a frase "tranquilo" e o veredito "bom".
      assessment: { situation: situation("spending_below_expected", { diff: money(2000) }), verdict: "good", status: "good" },
    },
    ...options,
  });
  server.resetHandlers(...api.handlers);
  return api;
};

/** Esmaecido em 0,55 por ele mesmo ou por um ancestral. */
const dimmed = (el) => {
  for (let n = el; n; n = n.parentElement) if (n.style?.opacity === "0.55") return true;
  return false;
};
const skeletons = () => document.querySelectorAll("[data-phase]");

describe("troca de período: Saldo total, etiqueta e frase do topo (pacote 1)", () => {
  it("o anterior fica esmaecido em 0,55 até o novo chegar; nunca esqueleto na mesma organização", async () => {
    const api = serve();
    render(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: false }} dataMode="live" organizationId="org-switch" onNewTx={vi.fn()} />
      </FinclaPageContext.Provider>,
    );
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    await waitFor(() => expect(screen.getByTestId("overview-statement")).toBeTruthy());
    await new Promise((r) => setTimeout(r, 400));
    const chipBefore = screen.getByTestId("overview-verdict").textContent;
    const phraseBefore = screen.getByTestId("overview-statement").textContent;
    expect(dimmed(screen.getByTestId("overview-balance-BRL"))).toBe(false);

    let release;
    api.state.gate = new Promise((r) => { release = r; });
    fireEvent.click(document.querySelector('button[aria-haspopup="dialog"]'));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /Mês passado/ }));
    await waitFor(() => expect(screen.getByTestId("period-dim")).toHaveAttribute("aria-busy", "true"));
    await new Promise((r) => setTimeout(r, 450)); // passa do tempo em que um esqueleto apareceria

    expect(screen.getByTestId("overview-balance-BRL")).toHaveTextContent("5.000,00");
    expect(dimmed(screen.getByTestId("overview-balance-BRL"))).toBe(true);
    expect(screen.getByTestId("overview-verdict")).toHaveTextContent(chipBefore);
    expect(dimmed(screen.getByTestId("overview-verdict"))).toBe(true);
    expect(screen.getByTestId("overview-statement").textContent).toBe(phraseBefore);
    expect(dimmed(screen.getByTestId("overview-statement"))).toBe(true);
    // BUG-05: a opacidade fica no contêiner, nunca no <p> da animação de entrada (fill both prende a opacidade em 1 no navegador).
    expect(screen.getByTestId("overview-statement").style.opacity).toBe("");
    expect(screen.getByTestId("overview-statement-dim").style.opacity).toBe("0.55");
    expect(skeletons()).toHaveLength(0);
    release();
  });
});
