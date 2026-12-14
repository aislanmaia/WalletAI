/** @vitest-environment jsdom */

import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { DashboardPage } from "../../../pages/DashboardPage.jsx";
import { FAKE_TODAY, apiTransaction, dashboardApi } from "../../../../test/fakeDashboardApi.js";
import { T } from "../../../tokens";
import { RHYTHM_TONE_LIMITS } from "../overviewThresholds.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * Gráfico de ritmo na Visão Geral (#372), com a API dublada por MSW e o recharts de verdade.
 * Relógio: 15/04/2026, dia 15 de 30. Renda 4.800 → o previsto até hoje é R$ 2.400.
 */
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());

const original = { ...RHYTHM_TONE_LIMITS };
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(FAKE_TODAY.getTime() + 86400000)); // aparelho um dia à frente da organização (T22)
  localStorage.clear();
});
afterEach(() => {
  Object.assign(RHYTHM_TONE_LIMITS, original);
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const onNav = vi.fn();
const DEFAULT_INCOME = 4800;
function serve(spent, { projection, refunds = 0 } = {}) {
  const api = dashboardApi({
    // A receita do período (3.000) é de propósito diferente da renda do perfil (4.800): o previsto segue o perfil.
    summary: { total_income: 3000, total_expenses: spent, total_refunds: refunds, balance: 3000 - spent + refunds, total_transactions: 1 },
    transactions: [apiTransaction({ id: "t1", description: "Mercado", value: spent, date: "2026-04-10" })],
    ...(projection ? { projection } : {}),
  });
  server.resetHandlers(...api.handlers);
}
async function renderDash(spent, { income = DEFAULT_INCOME, today, projection, refunds = 0 } = {}) {
  if (today) vi.setSystemTime(new Date(today.getTime() + 86400000)); // aparelho um dia à frente da organização (T22)
  serve(spent, { projection, refunds });
  const view = render(
    <DashboardPage onNav={onNav} stateCtrl={{ mounted: true, isMobile: false }} dataMode="live" organizationId="org-rtl" onNewTx={vi.fn()} declaredMonthlyIncome={income} />,
  );
  await screen.findByTestId("rhythm-label-spent");
  return view;
}

const LINE = { green: T.green, amber: T.amber, red: T.red };
const DEEP = { green: T.greenDeep, amber: T.amberDeep, red: T.redDeep };
const spentStroke = (container) => container.querySelector('[data-testid="rhythm-chart"] .recharts-line-curve[stroke]:not([stroke-dasharray])')?.getAttribute("stroke");
const tickTexts = (container, axis) => [...container.querySelectorAll(`.recharts-${axis} .recharts-cartesian-axis-tick-value`)].map((n) => n.textContent);

describe("RhythmSection — gráfico de ritmo", () => {
  it.each([
    ["abaixo do previsto", 2000, "green"],
    ["até 10 pontos acima", 2700, "amber"],
    ["mais de 10 pontos acima", 3400, "red"],
  ])("a cor da linha, da bolinha e do balão segue o tom do ritmo: %s", async (_n, spent, tone) => {
    const { container } = await renderDash(spent);
    expect(screen.getByTestId("rhythm-chart")).toHaveAttribute("data-tone", tone);
    expect(spentStroke(container)).toBe(LINE[tone]);
    expect(screen.getByTestId("rhythm-dot-spent")).toHaveAttribute("fill", LINE[tone]);
    expect(screen.getByTestId("rhythm-label-spent")).toHaveAttribute("data-fill", DEEP[tone]);
  });

  it("o previsto e o tom seguem a renda mensal do perfil, mesmo com gasto acima dela (dia 30)", async () => {
    await renderDash(5300, { today: new Date(2026, 3, 30, 10) });
    expect(screen.getByTestId("rhythm-label-expected")).toHaveTextContent("Previsto R$ 4.800");
    expect(screen.getByTestId("rhythm-label-spent")).toHaveTextContent("Gasto R$ 5.300");
    expect(screen.getByTestId("rhythm-chart")).toHaveAttribute("data-tone", "red"); // +10,4 pontos
  });

  it("sem renda no perfil: sem linha nem rótulo de previsto, e a linha do gasto fica neutra", async () => {
    const { container } = await renderDash(2000, { income: null });
    expect(screen.queryByTestId("rhythm-label-expected")).toBeNull();
    expect(screen.queryByTestId("rhythm-dot-expected")).toBeNull();
    expect(screen.getByTestId("rhythm-chart")).toHaveAttribute("data-tone", "none");
    expect(spentStroke(container)).toBe(T.inkMid);
    expect(container.querySelector('[data-testid="rhythm-chart"] .recharts-line-curve[stroke-dasharray]')).toBeNull();
    expect(screen.getByTestId("rhythm-label-spent")).toHaveTextContent("Gasto R$ 2.000");
  });

  it("o limite vem da constante única: trocar o valor muda a cor", async () => {
    RHYTHM_TONE_LIMITS.amberUpTo = 25;
    const { container } = await renderDash(3400); // +20,8 pontos
    expect(screen.getByTestId("rhythm-chart")).toHaveAttribute("data-tone", "amber");
    expect(spentStroke(container)).toBe(LINE.amber);
  });

  it("escreve os valores nos rótulos e o eixo em português", async () => {
    const { container } = await renderDash(2000);
    expect(screen.getByTestId("rhythm-label-spent")).toHaveTextContent("Gasto R$ 2.000");
    expect(screen.getByTestId("rhythm-label-expected")).toHaveTextContent("Previsto R$ 2.400");
    expect(tickTexts(container, "yAxis")).toEqual(["R$ 0", "2 mil", "4 mil"]);
  });

  it("eixo X: 1, 15, hoje e 30 (o 15 cede lugar ao hoje quando coincidem)", async () => {
    const a = await renderDash(2000); // dia 15
    expect(tickTexts(a.container, "xAxis")).toEqual(["1", "hoje", "30"]);
    a.unmount();
    const b = await renderDash(2000, { today: new Date(2026, 3, 22, 10) });
    expect(tickTexts(b.container, "xAxis")).toEqual(["1", "15", "hoje", "30"]);
  });

  it("F-31: com hoje a dois dias do fim, o 30 continua no eixo", async () => {
    const { container } = await renderDash(2000, { today: new Date(2026, 3, 28, 10) });
    expect(tickTexts(container, "xAxis")).toEqual(["1", "15", "hoje", "30"]);
  });

  it("F-30: os rótulos arredondam para o real, como na prancha (sem centavos)", async () => {
    await renderDash(2464.4); // previsto até hoje: 2.400
    expect(screen.getByTestId("rhythm-label-spent")).toHaveTextContent(/^Gasto R\$ 2\.464$/);
    expect(screen.getByTestId("rhythm-label-expected")).toHaveTextContent(/^Previsto R\$ 2\.400$/);
  });

  it.each([
    [2464.5, "Gasto R$ 2.465"],
    [2464.49, "Gasto R$ 2.464"],
    [999.5, "Gasto R$ 1.000"],
  ])("F-30: arredondamento no ,5 (R$ %s)", async (spent, text) => {
    await renderDash(spent);
    expect(screen.getByTestId("rhythm-label-spent").textContent).toBe(text);
  });

  it("moeda base fora do ar: os rótulos dizem 'Gasto —' e 'Previsto —', nunca balão vazio", async () => {
    const orgId = "org-sem-moeda";
    const api = dashboardApi({
      summary: { total_income: 3000, total_expenses: 2000, total_refunds: 0, balance: 1000, total_transactions: 1 },
      transactions: [apiTransaction({ id: "t1", description: "Mercado", value: 2000, date: "2026-04-10" })],
    });
    server.resetHandlers(http.get("*/v1/organizations/:id", () => HttpResponse.json({ detail: "fora do ar" }, { status: 503 })), ...api.handlers);
    render(<DashboardPage onNav={onNav} stateCtrl={{ mounted: true, isMobile: false }} dataMode="live" organizationId={orgId} onNewTx={vi.fn()} declaredMonthlyIncome={DEFAULT_INCOME} />);
    await waitFor(() => expect(screen.getByTestId("rhythm-label-spent").textContent).toBe("Gasto —"), { timeout: 4000 });
    expect(screen.getByTestId("rhythm-label-expected").textContent).toBe("Previsto —");
  });

  it("F-44: o gasto do gráfico guarda os centavos do card (R$ 1.730,25), não um inteiro arredondado", async () => {
    await renderDash(1730.25);
    expect(screen.getByTestId("rhythm-chart")).toHaveAttribute("aria-label", expect.stringContaining("R$ 1.730,25"));
    expect(screen.getByTestId("rhythm-label-spent")).toHaveTextContent(/^Gasto R\$ 1\.730$/);
  });

  it("o previsto fica acima e o gasto abaixo quando o previsto é o ponto mais alto", async () => {
    await renderDash(2000);
    const e = Number(screen.getByTestId("rhythm-label-expected").dataset.y);
    const s = Number(screen.getByTestId("rhythm-label-spent").dataset.y);
    expect(e).toBeLessThan(s);
  });

  it("o card tem só título, frase, 'Abrir ritmo' e o gráfico: sem faixa de ritmo nem legenda", async () => {
    await renderDash(2000);
    expect(screen.getByText("Gasto acumulado no mês contra o previsto pela sua renda.")).toBeInTheDocument();
    const card = screen.getByTestId("rhythm-chart").parentElement;
    expect(card).not.toHaveTextContent(/à frente do ritmo|acima do ritmo/);
    expect(card).not.toHaveTextContent(/dia 15\/30/);
    expect(screen.queryByText("Projeção")).toBeNull();
    expect(card).not.toHaveTextContent(/Comprometido/);
  });

  it.each([
    [2000, "abaixo do previsto"],
    [3400, "acima do previsto"],
  ])("o gráfico diz em palavras onde o gasto está (%s)", async (spent, phrase) => {
    await renderDash(spent);
    expect(screen.getByTestId("rhythm-chart")).toHaveAttribute("aria-label", expect.stringContaining(phrase));
    expect(screen.getByTestId("rhythm-chart")).toHaveAttribute("role", "img");
  });

  it("a linha 'Comprometido' não existe, mesmo com recorrências a vencer", async () => {
    const { container } = await renderDash(2000, { projection: [{ type: "expense", date: "2026-04-20", value: 300 }] });
    expect(container.querySelector('.recharts-line-curve[stroke="#7C3AED"]')).toBeNull();
    expect(screen.getByTestId("rhythm-chart").parentElement).not.toHaveTextContent(/Comprometido/);
    expect(fs.readFileSync(path.resolve(__dirname, "../../moodV4.jsx"), "utf8")).not.toMatch(/Comprometido/);
  });

  it("'Abrir ritmo' leva à tela de Ritmo", async () => {
    await renderDash(2000);
    fireEvent.click(screen.getByRole("button", { name: "Abrir ritmo" }));
    expect(onNav).toHaveBeenCalledWith("rhythm");
  });

  it("com estorno no período, o gráfico usa o gasto líquido e concorda com o card (verde, abaixo do previsto)", async () => {
    // Renda 3.000, dia 15/30 → previsto 1.500. Bruto 1.800 − estorno 500 = líquido 1.300.
    const { container } = await renderDash(1800, { income: 3000, refunds: 500 });
    expect(screen.getByTestId("rhythm-label-spent")).toHaveTextContent("Gasto R$ 1.300");
    expect(screen.getByTestId("rhythm-label-expected")).toHaveTextContent("Previsto R$ 1.500");
    expect(screen.getByTestId("rhythm-chart")).toHaveAttribute("data-tone", "green");
    expect(spentStroke(container)).toBe(LINE.green);
    expect(screen.getByTestId("rhythm-chart")).toHaveAttribute("aria-label", expect.stringContaining("abaixo do previsto"));
  });

  it.each(["ultimos_30", "tres_meses", "seis_meses", "doze_meses", "ano_ytd"])(
    "período que não cabe num mês civil (%s): sem previsto e linha neutra",
    async (presetId) => {
      localStorage.setItem("fincla.dashboard.period.v1", JSON.stringify({ version: 1, orgs: { "org-rtl": { presetId, customStart: "2026-04-01", customEnd: "2026-04-15" } } }));
      const { container } = await renderDash(2000);
      expect(screen.queryByTestId("rhythm-label-expected")).toBeNull();
      expect(screen.getByTestId("rhythm-chart")).toHaveAttribute("data-tone", "none");
      expect(spentStroke(container)).toBe(T.inkMid);
    },
  );

  it("personalizado que cruza meses: sem previsto e linha neutra", async () => {
    localStorage.setItem("fincla.dashboard.period.v1", JSON.stringify({ version: 1, orgs: { "org-rtl": { presetId: "personalizado", customStart: "2026-03-20", customEnd: "2026-04-10" } } }));
    const { container } = await renderDash(2000);
    expect(screen.queryByTestId("rhythm-label-expected")).toBeNull();
    expect(screen.getByTestId("rhythm-chart")).toHaveAttribute("data-tone", "none");
    expect(spentStroke(container)).toBe(T.inkMid);
  });
});
