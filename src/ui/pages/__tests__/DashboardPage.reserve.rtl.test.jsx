/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FAKE_TODAY, FIXTURE_ORG_ID, overviewApi } from "../../../test/fakeOverviewApi.js";
import { balanceOf } from "../../../test/fakeOverviewScreenA.js";
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * API dublada pela rede (MSW): o saldo, a reserva das metas e o "disponível" chegam em `balance` da
 * chamada única `GET /v1/overview` (o "disponível" é conta do servidor). Relógio: 15/12/2026.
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

/** `reserved`: a reserva das metas (`null` = o servidor não devolveu reserva). O "disponível" é conta do SERVIDOR (`balance.available`). */
function serve({ total = 5000, reserved = null, goals } = {}) {
  api = overviewApi({ overview: { balance: balanceOf({ total, reserved, goals }) } });
  server.resetHandlers(...api.handlers);
}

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

async function renderDash() {
  render(
    <DashboardPage onNav={vi.fn()} stateCtrl={{ mounted: true, isMobile: false }} dataMode="live" organizationId={FIXTURE_ORG_ID} onNewTx={vi.fn()} />,
  );
  await waitFor(() => {
    expect(screen.getByTestId("dashboard-headline-saldo-conta").textContent).toMatch(/\d/);
  });
}

/**
 * Todo aporte sai de algum lugar (Owner, 2026-11-05). O que fica reservado nas metas
 * continua no saldo do banco: o número grande é o "Saldo total" (soma das contas, #369) e
 * a divisão entre o que dá para gastar e o que está reservado aparece logo abaixo dele.
 */
describe("DashboardPage — reserva das metas no saldo", () => {

  it("com reserva: o Saldo total segue sendo a soma das contas e a divisão mostra o disponível, a reserva por meta e a sugestão", async () => {
    serve({ total: 5000, reserved: 400, goals: [{ name: "Viagem para o Nordeste", amount: 400 }] });
    await renderDash();
    const headline = screen.getByTestId("dashboard-headline-saldo-conta");
    expect(headline.textContent).toContain("Saldo total");
    expect(headline.textContent).toMatch(/R\$\s5\.000,00/);
    const breakdown = await screen.findByTestId("goal-reserve-breakdown");
    expect(breakdown.textContent).toMatch(/Disponível\s*R\$\s4\.600,00/);
    expect(breakdown.textContent).toContain("Reservado em 1 meta");
    expect(breakdown.textContent).toContain("Viagem para o Nordeste");
    expect(breakdown.textContent).toMatch(/Gaste até R\$\s4\.600,00 sem mexer nas suas metas/);
  });

  it("gastos acima do disponível: avisa que o dinheiro das metas está sendo usado", async () => {
    serve({ total: 250, reserved: 400 });
    await renderDash();
    expect((await screen.findByTestId("goal-reserve-breakdown")).textContent).toMatch(/usando R\$\s150,00 do dinheiro das metas/);
  });

  it("total já negativo: o dinheiro das metas foi todo usado — nunca um valor maior que a reserva", async () => {
    serve({ total: -2005.29, reserved: 150 });
    await renderDash();
    const text = (await screen.findByTestId("goal-reserve-breakdown")).textContent;
    expect(text).toMatch(/usou todo o dinheiro das metas \(R\$\s150,00\) e está R\$\s2\.005,29 no negativo/);
    expect(text).not.toMatch(/2\.155,29 do dinheiro das metas/);
    // The total keeps its sign: "R$ 2.005,29" would read as money the account has.
    expect(screen.getByTestId("dashboard-headline-saldo-conta").textContent).toMatch(/[−-]R\$\s2\.005,29/);
  });

  it("total zerado: tudo o que era das metas já foi gasto, sem saldo negativo", async () => {
    serve({ total: 0, reserved: 150 });
    await renderDash();
    expect((await screen.findByTestId("goal-reserve-breakdown")).textContent).toMatch(/usando R\$\s150,00 do dinheiro das metas/);
  });

  it("sem reserva (ou leitura de reserva falhou): o cartão fica como sempre foi", async () => {
    serve({ total: 5000, reserved: null });
    await renderDash();
    const headline = screen.getByTestId("dashboard-headline-saldo-conta");
    expect(headline.textContent).toContain("Saldo total");
    expect(headline.textContent).toMatch(/R\$\s5\.000,00/);
    expect(screen.queryByTestId("goal-reserve-breakdown")).not.toBeInTheDocument();
  });
});
