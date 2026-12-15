import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildRhythmChart as buildRhythmChartAt } from "../useDashboardData.js";

// O "hoje" da curva é o da ORGANIZAÇÃO e chega como argumento (nunca o relógio do aparelho).
let TODAY = "2026-12-13";
const buildRhythmChart = (tx, summary, start, end, base = null, rates = null, upTo = null) => buildRhythmChartAt(tx, summary, start, end, base, rates, upTo, TODAY);

/**
 * fincla-frontend#331: a forma da curva "real" do Ritmo de Gastos vinha da soma
 * nominal do dia — US$ 100 contavam como R$ 100. A curva é escalada para o total
 * convertido, então o fim batia e o meio mentia.
 */
const RATES = [{ base: "USD", quote: "BRL", rate: "5.0000000000", quoted_on: "2026-10-31" }];
const exp = (date, value, currency) => ({ type: "expense", date, value, value_currency: currency });
const SUMMARY = { total_expenses: 600, total_income: 1000 };

describe("buildRhythmChart — moedas (#331)", () => {
  it("o 1º dia (R$ 100) pesa 100 de 600, não 300 como na soma nominal", () => {
    const { series } = buildRhythmChart(
      [exp("2026-10-01", 100, "BRL"), exp("2026-10-02", 100, "USD")],
      SUMMARY, "2026-10-01", "2026-10-31", "BRL", RATES,
    );
    expect(series[0].real).toBe(100);
    expect(series[1].real).toBe(600);
  });

  it("sem taxa para a moeda estrangeira, a curva não é desenhada", () => {
    const { series } = buildRhythmChart(
      [exp("2026-10-01", 100, "BRL"), exp("2026-10-02", 100, "USD")],
      SUMMARY, "2026-10-01", "2026-10-31", "BRL", [],
    );
    expect(series).toEqual([]);
  });
});

describe("buildRhythmChart — centavos preservados (F-44)", () => {
  it("diário: o ponto de hoje é o total do período com centavos", () => {
    const { series } = buildRhythmChart(
      [exp("2026-10-01", 1000, "BRL"), exp("2026-10-02", 730.25, "BRL")],
      { total_expenses: 1730.25, total_income: 5000 }, "2026-10-01", "2026-10-31", "BRL", [],
    );
    expect(series[1].real).toBe(1730.25);
  });

  it("semanal (período longo): também sem arredondar para o real", () => {
    const { rhythmMode, series } = buildRhythmChart(
      [exp("2026-01-05", 1000, "BRL"), exp("2026-03-02", 730.25, "BRL")],
      { total_expenses: 1730.25, total_income: 9000 }, "2026-01-01", "2026-04-30", "BRL", [],
    );
    expect(rhythmMode).toBe("weekly");
    const reals = series.map((p) => p.real).filter((v) => v != null);
    expect(reals.at(-1)).toBe(1730.25);
  });
});

/**
 * Revisão de conjunto, achados 1 e 6: a curva é "gasto até hoje, líquido de estorno", cada estorno
 * no SEU dia, e a parcela datada depois de hoje não entra em ponto nenhum.
 */
describe("buildRhythmChart: gasto até hoje, líquido, estorno no dia dele", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 10, 10, 0, 0)); // 10/11/2026
    TODAY = "2026-11-10";
  });
  afterEach(() => { vi.useRealTimers(); TODAY = "2026-12-13"; });

  const tx = [
    exp("2026-11-02", 500, "BRL"),
    { type: "refund", date: "2026-11-05", value: 200, value_currency: "BRL" },
    exp("2026-11-08", 1000, "BRL"),
    exp("2026-11-25", 1200, "BRL"), // parcela futura
  ];
  const full = { total_expenses: 2700, total_refunds: 200, total_income: 6000 };
  const upToToday = { total_expenses: 1500, total_refunds: 200, total_income: 0 };

  it("desconta o estorno só a partir do dia dele e para o gasto no ponto de hoje (1.300), sem a parcela de 25/11", () => {
    const { series } = buildRhythmChart(tx, full, "2026-11-01", "2026-11-30", "BRL", [], upToToday);
    const real = series.map((p) => p.real);
    expect(real[3]).toBe(500); // 4/11: o estorno ainda não aconteceu
    expect(real[4]).toBe(300); // 5/11: 500 - 200
    expect(real[7]).toBe(1300); // 8/11: 1.500 - 200
    expect(real[9]).toBe(1300); // hoje
    expect(real[10]).toBeNull(); // 11/11 em diante: nada
    expect(real[24]).toBeNull(); // a parcela de 25/11 não desenha nada
  });

  it("estorno maior que o gasto até ali não deixa a curva abaixo de zero", () => {
    const { series } = buildRhythmChart(
      [exp("2026-11-08", 100, "BRL"), { type: "refund", date: "2026-11-03", value: 80, value_currency: "BRL" }],
      { total_expenses: 100, total_refunds: 80, total_income: 0 }, "2026-11-01", "2026-11-30", "BRL", [],
      { total_expenses: 100, total_refunds: 80, total_income: 0 },
    );
    expect(series[2].real).toBe(0); // 3/11: estorno sem gasto antes = 0, não -80
    expect(series[7].real).toBe(20); // 8/11: 100 - 80
  });

  it("estorno em dólar entra na base pela mesma cotação do total", () => {
    const { series } = buildRhythmChart(
      [exp("2026-11-02", 600, "BRL"), { type: "refund", date: "2026-11-04", value: 20, value_currency: "USD" }],
      { total_expenses: 600, total_refunds: 100, total_income: 0 }, "2026-11-01", "2026-11-30", "BRL", RATES,
      { total_expenses: 600, total_refunds: 100, total_income: 0 },
    );
    expect(series[3].real).toBe(500); // 600 - (US$ 20 x 5)
  });
});
