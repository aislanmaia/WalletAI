import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../api/analytics", () => ({ getByCategory: vi.fn(), getMonthlyEvolution: vi.fn(), getSpendingRhythm: vi.fn() }));
vi.mock("../../../api/transactions", () => ({ listTransactions: vi.fn() }));
vi.mock("../periodConsolidation.js", () => ({ fetchExpenseConsolidation: vi.fn(async () => ({ target_currency: "BRL", rates: [] })) }));

import { getByCategory, getMonthlyEvolution, getSpendingRhythm } from "../../../api/analytics";
import { listTransactions } from "../../../api/transactions";
import { buildDriftData, buildVelocityDailyFromTransactions, fetchReportsAnalytics } from "../reportsAdapter.js";

// F-H1: o ritmo diário se corta no hoje da ORGANIZAÇÃO, e um rótulo de mês sem ano toma o ano dela, nunca o do aparelho.
const month = (m, expenses) => ({ year: 2026, month: m, total_income: "5000.00", total_expenses: expenses });
const tx = (date, value) => ({ type: "expense", date, value, value_currency: "BRL" });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getMonthlyEvolution).mockResolvedValue({ months: [month(11, "900.00"), month(12, "900.00")] });
  vi.mocked(getSpendingRhythm).mockResolvedValue({ months: ["dez"], categories: [{ tag_name: "Moradia", monthly_totals: [900] }] });
  vi.mocked(getByCategory).mockResolvedValue({ categories: [] });
  vi.mocked(listTransactions).mockResolvedValue({ transactions: [tx("2026-12-02", 300), tx("2026-12-09", 600)], total: 2, page: 1, limit: 100, pages: 1 });
});

describe("buildVelocityDailyFromTransactions", () => {
  it("corta o mês corrente no dia de hoje da organização (09/12), não no último dia do mês", () => {
    const daily = buildVelocityDailyFromTransactions([tx("2026-12-02", 300), tx("2026-12-09", 600)], "2026-12-01", "2026-12-31", 900, "2026-12-09");
    expect(daily).toHaveLength(9);
  });
  it("sem o dia da organização o mês é mostrado inteiro (nada é cortado por um dia do aparelho)", () => {
    expect(buildVelocityDailyFromTransactions([tx("2026-12-02", 300)], "2026-12-01", "2026-12-31", 900)).toHaveLength(31);
  });
});

describe("buildDriftData", () => {
  it("um rótulo de mês sem ano toma o ano da organização", () => {
    const { driftData } = buildDriftData({ months: ["dez"], categories: [] }, 2026);
    expect(driftData[0].mes).toMatch(/'26$/);
  });
});

describe("fetchReportsAnalytics recebe o dia da organização e o entrega", () => {
  it("o ritmo diário vem cortado em 09/12 e o rótulo do ritmo toma o ano de 2026", async () => {
    const result = await fetchReportsAnalytics("org-1", "6m", "2026-12-09");
    expect(result.velocityDaily).toHaveLength(9);
    expect(result.drift.driftData[0].mes).toMatch(/'26$/);
  });
  it("com o dia de 31/12 o mesmo mês corrente vem inteiro", async () => {
    const result = await fetchReportsAnalytics("org-1", "6m", "2026-12-31");
    expect(result.velocityDaily).toHaveLength(31);
  });
});
