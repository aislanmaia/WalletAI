import { describe, expect, it } from "vitest";

import { evidenceChipText, formatMetricValue } from "../aiMetricLabels.js";

const labels = {
  "get_financial_health/emergency_fund_months": { label: "Reserva de emergência", unit: "months", values: null },
  "get_financial_health/income_commitment": { label: "Comprometimento da renda", unit: "ratio", values: null },
  "list_goals/progress_percent (Reserva)": { label: "Progresso da meta (Reserva)", unit: "percent", values: null },
  "list_debts/amount (Carro)": { label: "Parcela (Carro)", unit: "money", values: null },
  "get_financial_health/cash_flow_risk": {
    label: "Risco do fluxo de caixa", unit: null, values: { low: "baixo", medium: "médio", high: "alto" },
  },
};

const chip = (source_tool, metric, value) => evidenceChipText({ source_tool, metric, value }, labels);

describe("evidenceChipText", () => {
  it("shows the name and the value in its unit", () => {
    expect(chip("get_financial_health", "emergency_fund_months", 5.3)).toBe("Reserva de emergência: 5,3 meses");
    expect(chip("get_financial_health", "income_commitment", 0.591)).toBe("Comprometimento da renda: 59,1%");
    expect(chip("list_goals", "progress_percent (Reserva)", 20)).toBe("Progresso da meta (Reserva): 20%");
    expect(chip("list_debts", "amount (Carro)", 1563.46)).toBe("Parcela (Carro): 1.563,46");
  });

  it("translates a value that is itself a code", () => {
    expect(chip("get_financial_health", "cash_flow_risk", "low")).toBe("Risco do fluxo de caixa: baixo");
  });

  it("shows only the value when the metric has no name, never the code", () => {
    expect(chip("list_debts", "some_new_field", 3)).toBe("3");
    expect(evidenceChipText({ source_tool: "x", metric: "y_z", value: 1 }, undefined)).toBe("1");
  });
});

describe("formatMetricValue", () => {
  it("never prints true/false/null in English", () => {
    expect(formatMetricValue(true, null)).toBe("sim");
    expect(formatMetricValue(false, null)).toBe("não");
    expect(formatMetricValue(null, null)).toBe("—");
  });

  it("says one month in the singular, also when it rounds to one", () => {
    expect(formatMetricValue(1, { unit: "months" })).toBe("1 mês");
    expect(formatMetricValue(0.96, { unit: "months" })).toBe("1 mês");
    expect(formatMetricValue(1.04, { unit: "months" })).toBe("1 mês");
    expect(formatMetricValue(1.3, { unit: "months" })).toBe("1,3 meses");
  });

  it("writes a currency symbol only when the metric names a real currency", () => {
    const money = { label: "Total", unit: "money", values: null };
    const nbsp = /\u00a0/g;
    const moneyLabels = {
      "list_debts/total (USD)": money,
      "list_debts/amount (Carro)": money,
      "list_debts/amount (BMG)": money,
    };
    const moneyChip = (metric) =>
      evidenceChipText({ source_tool: "list_debts", metric, value: 10 }, moneyLabels).replace(nbsp, " ");
    expect(moneyChip("total (USD)")).toBe("Total: US$ 10,00");
    // The card or debt may be in its own currency: no symbol we cannot vouch for.
    expect(moneyChip("amount (Carro)")).toBe("Total: 10,00");
    // Three capitals that are not a currency (a bank) do not become one.
    expect(moneyChip("amount (BMG)")).toBe("Total: 10,00");
  });
});
